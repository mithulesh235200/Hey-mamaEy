-- Meet someone — topic-based stranger pairing (the cold-start fix).
--
-- An identity with no contacts has nobody to talk to; every messenger
-- suffers this. Meet pairs two people who BOTH asked for the same topic
-- into one shared room: no phone number, no invite, both sides opted in.
--
--   meet_queue  — who is waiting right now. One row per identity; seen_at
--                 is the heartbeat (a dead client stops matching after
--                 30 minutes), created_at keeps first-join time so the
--                 FIFO order is fair. `avoid` carries my device-local
--                 blocklist + people I skipped this session: it rides
--                 along with the waiting row so BOTH sides' match
--                 queries skip a pair (the blocklist never lives here).
--   meet_recent — the sticky pairing: after a match both sides keep
--                 getting the SAME room back for 30 minutes, so a
--                 crashed tab can never lose its match or quietly
--                 re-queue itself over it. At most ONE row per identity.
--
-- Client RPCs:
--   meet_join(p_me, p_topic, p_avoid) -> jsonb
--       {status:'matched', other, space:{...}}
--     | {status:'waiting', waiting:<count for this topic>}
--     | {status:'busy'}                  (rate-limited tick, retry)
--   meet_leave(p_me)                    -> boolean (stop waiting)
--   meet_skip(p_me, p_other)            -> boolean (drop the sticky pair
--                                           on BOTH sides)
--
-- Matching rules: same topic · seen in the last 30 minutes · neither side
-- avoiding the other · and NEVER a pair that already has a direct thread
-- (you meet each other at most once — an old room, if any, stays an
-- ordinary chat). Pairing records mutual dm_approvals consent and opens
-- THE room through the existing get_or_create_direct_space.

CREATE TABLE IF NOT EXISTS public.meet_queue (
  identity text PRIMARY KEY,
  topic text NOT NULL DEFAULT 'random',
  avoid text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.meet_recent (
  identity text NOT NULL,
  other text NOT NULL,
  topic text NOT NULL DEFAULT 'random',
  matched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (identity, other)
);

CREATE INDEX IF NOT EXISTS meet_queue_topic_idx
  ON public.meet_queue (topic, created_at);

-- Waiting-room tables are written only through SECURITY DEFINER functions
-- (same lockdown as dm_requests): no direct client access at all.
ALTER TABLE public.meet_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meet_recent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.meet_queue FROM anon, authenticated;
REVOKE ALL ON public.meet_recent FROM anon, authenticated;
GRANT ALL ON public.meet_queue TO service_role;
GRANT ALL ON public.meet_recent TO service_role;

-- Put me on the waiting list for a topic — or pair me with the first person
-- already waiting for it.
CREATE OR REPLACE FUNCTION public.meet_join(
  p_me text,
  p_topic text DEFAULT 'random',
  p_avoid text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me text := left(btrim(coalesce(p_me, '')), 64);
  v_topic text := left(coalesce(nullif(btrim(p_topic), ''), 'random'), 24);
  v_avoid text := left(coalesce(p_avoid, ''), 2000);
  v_partner text;
  v_space public.spaces%ROWTYPE;
  v_thread public.direct_threads%ROWTYPE;
  v_result jsonb;
  v_waiting int;
BEGIN
  IF v_me = '' OR position('|' in v_me) > 0 THEN
    RAISE EXCEPTION 'Identity required';
  END IF;

  -- Sticky pairing FIRST: if I was matched recently, hand back THAT room —
  -- even to a rate-limited poll, so a match can never be missed. The
  -- membership check means a room I left never counts (no zombie chats).
  SELECT r.other INTO v_partner
    FROM public.meet_recent r
   WHERE r.identity = v_me AND r.matched_at > now() - interval '30 minutes'
   ORDER BY r.matched_at DESC
   LIMIT 1;
  IF FOUND THEN
    SELECT * INTO v_thread
      FROM public.direct_threads
     WHERE pair_key = least(v_me, v_partner) || '|' || greatest(v_me, v_partner);
    IF FOUND THEN
      SELECT * INTO v_space FROM public.spaces WHERE id = v_thread.space_id;
      IF v_space.id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.space_members sm
         WHERE sm.space_id = v_space.id AND sm.user_id = v_me
      ) THEN
        RETURN jsonb_build_object(
          'status', 'matched', 'other', v_partner, 'space', to_jsonb(v_space)
        );
      END IF;
    END IF;
    -- Room gone (deleted, or I left it): forget the pairing, start fresh.
    DELETE FROM public.meet_recent WHERE identity = v_me AND other = v_partner;
  END IF;

  -- Light bucket so runaway pollers cannot hammer the tables; a legitimate
  -- 2.5-second poll is ~120 calls per window.
  IF NOT public.bump_rate_limit('meet:' || v_me, 300, 300) THEN
    RETURN jsonb_build_object('status', 'busy');
  END IF;

  -- Housekeeping: ghosts nobody has pinged in a day die here.
  DELETE FROM public.meet_queue WHERE seen_at < now() - interval '24 hours';
  DELETE FROM public.meet_recent WHERE matched_at < now() - interval '24 hours';

  -- On the waiting list (the heartbeat refreshes seen_at; created_at keeps
  -- its first-join time so the FIFO order stays fair).
  INSERT INTO public.meet_queue (identity, topic, avoid, created_at, seen_at)
  VALUES (v_me, v_topic, v_avoid, now(), now())
  ON CONFLICT (identity) DO UPDATE
    SET topic = EXCLUDED.topic, avoid = EXCLUDED.avoid, seen_at = now();

  -- First person waiting for MY topic who doesn't mind me and whom I don't
  -- mind — never someone I already have a direct room with.
  SELECT q.identity INTO v_partner
    FROM public.meet_queue q
   WHERE q.identity <> v_me
     AND q.topic = v_topic
     AND q.seen_at > now() - interval '30 minutes'
     AND NOT (string_to_array(q.avoid, ',') @> ARRAY[v_me])
     AND NOT (string_to_array(v_avoid, ',') @> ARRAY[q.identity])
     AND NOT EXISTS (
       SELECT 1 FROM public.direct_threads dt
        WHERE dt.pair_key = least(v_me, q.identity) || '|' || greatest(v_me, q.identity)
     )
   ORDER BY q.created_at ASC
   LIMIT 1;

  IF v_partner IS NOT NULL THEN
    -- Pairing = mutual consent for this topic: remember it on both sides
    -- (each identity keeps at most ONE sticky row), drop both waiting rows
    -- and open THE room.
    DELETE FROM public.meet_recent WHERE identity IN (v_me, v_partner);
    INSERT INTO public.meet_recent (identity, other, topic, matched_at)
    VALUES (v_me, v_partner, v_topic, now()), (v_partner, v_me, v_topic, now());
    DELETE FROM public.meet_queue WHERE identity IN (v_me, v_partner);

    INSERT INTO public.dm_approvals (approved_by, approved_for)
    VALUES (v_me, v_partner), (v_partner, v_me)
    ON CONFLICT DO NOTHING;

    v_result := public.get_or_create_direct_space(v_me, v_partner, 'Meet: ' || v_topic, NULL);
    IF coalesce(v_result->>'status', '') = 'open' AND v_result->'space' IS NOT NULL THEN
      RETURN jsonb_build_object(
        'status', 'matched', 'other', v_partner, 'space', v_result->'space'
      );
    END IF;
    -- Unreachable in practice (consent was just recorded in this same
    -- transaction) — but never leave a half-pair behind: undo the sticky
    -- rows so both sides simply keep waiting.
    DELETE FROM public.meet_recent WHERE identity IN (v_me, v_partner);
    RAISE EXCEPTION 'MATCH_FAILED';
  END IF;

  SELECT count(*)::int INTO v_waiting
    FROM public.meet_queue
   WHERE topic = v_topic AND seen_at > now() - interval '30 minutes';

  RETURN jsonb_build_object('status', 'waiting', 'waiting', v_waiting);
END;
$$;

-- Stop waiting (dialog closed / cancelled). No-op once I have matched.
CREATE OR REPLACE FUNCTION public.meet_leave(p_me text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me text := left(btrim(coalesce(p_me, '')), 64);
BEGIN
  IF v_me = '' THEN
    RETURN false;
  END IF;
  DELETE FROM public.meet_queue WHERE identity = v_me;
  RETURN true;
END;
$$;

-- Skip / block / report the person I was just matched with: forget the
-- sticky pairing on BOTH sides so no poll hands it back. The room itself
-- stays — it is an ordinary chat now (leave or delete it like any other).
CREATE OR REPLACE FUNCTION public.meet_skip(p_me text, p_other text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me text := left(btrim(coalesce(p_me, '')), 64);
  v_other text := left(btrim(coalesce(p_other, '')), 64);
BEGIN
  IF v_me = '' OR v_other = '' OR v_me = v_other THEN
    RETURN false;
  END IF;
  DELETE FROM public.meet_recent
   WHERE (identity = v_me AND other = v_other)
      OR (identity = v_other AND other = v_me);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.meet_join(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meet_join(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.meet_leave(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meet_leave(text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.meet_skip(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meet_skip(text, text) TO anon, authenticated;
