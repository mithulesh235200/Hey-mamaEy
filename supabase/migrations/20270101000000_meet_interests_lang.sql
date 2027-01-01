-- Meet someone v2 — multi-interest matching + language filter.
--
-- vs 20261214000000_meet_queue.sql:
--   * `topic` now carries a COMMA-LIST of the interests the client picked
--     ("music,games"). Two people match when their lists OVERLAP, ranked by
--     how many interests they share and then by wait time (FIFO stays
--     fair). "random" is the wildcard: it matches any list, so picking
--     Anything never waits on an empty niche — and a niche picker still
--     gets first crack at people who share their tags.
--   * NEW p_lang ('' = no preference, or en/hi/ta): '' on either side
--     matches everyone, otherwise the languages must be equal — two people
--     who cannot share a language are never paired.
--   * meet_recent now stores EACH side's own interest list (it used to
--     write the joiner's topic onto both rows), and the sticky 30-minute
--     re-poll returns both lists so a reloaded tab can redraw the "you
--     both like" badge without re-matching.
--   * NEW meet_pool_counts(): waiting count PER INTEREST tag (aggregates
--     only, never identities) so the picker can show where the people are
--     before you queue.
--
-- Deploy safety: the old 3-argument meet_join is kept as a thin wrapper
-- (lang = '') so a client that has not picked up the new build keeps
-- working. Apply this migration FIRST and ship the frontend after — the
-- feature never breaks in between.

-- 1. Language column. Existing rows get '' = "no preference", which is
--    exactly how they matched before.
ALTER TABLE public.meet_queue
  ADD COLUMN IF NOT EXISTS lang text NOT NULL DEFAULT '';

-- 2. The new joiner: interests + language in, BOTH interest lists out.
CREATE OR REPLACE FUNCTION public.meet_join(
  p_me text,
  p_topic text,
  p_avoid text,
  p_lang text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me text := left(btrim(coalesce(p_me, '')), 64);
  -- Comma list of interests; 96 chars fits four of the longest tags.
  v_topic text := left(coalesce(nullif(btrim(p_topic), ''), 'random'), 96);
  v_avoid text := left(coalesce(p_avoid, ''), 2000);
  v_lang text := CASE WHEN left(coalesce(p_lang, ''), 8) IN ('en', 'hi', 'ta')
                      THEN left(p_lang, 8) ELSE '' END;
  v_partner text;
  v_mine text;
  v_theirs text;
  v_partner_topic text;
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
  -- Both interest lists come back with it (mine from my row, theirs from
  -- the partner's mirrored row) so the badge survives a reload.
  SELECT r.other, r.topic, pr.topic
    INTO v_partner, v_mine, v_theirs
    FROM public.meet_recent r
    LEFT JOIN public.meet_recent pr
           ON pr.identity = r.other AND pr.other = r.identity
   WHERE r.identity = v_me
     AND r.matched_at > now() - interval '30 minutes'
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
          'status', 'matched', 'other', v_partner, 'space', to_jsonb(v_space),
          'mine', coalesce(v_mine, 'random'), 'theirs', coalesce(v_theirs, '')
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
  INSERT INTO public.meet_queue (identity, topic, avoid, lang, created_at, seen_at)
  VALUES (v_me, v_topic, v_avoid, v_lang, now(), now())
  ON CONFLICT (identity) DO UPDATE
    SET topic = EXCLUDED.topic, avoid = EXCLUDED.avoid,
        lang = EXCLUDED.lang, seen_at = now();

  -- First suitable person waiting: same language (either side may say
  -- "any"), at least one shared interest ('random' matches anything),
  -- neither side avoiding the other, and NEVER someone I already have a
  -- direct room with (you meet each other at most once). Most shared
  -- interests first; ties go to whoever has waited longest.
  SELECT q.identity, q.topic INTO v_partner, v_partner_topic
    FROM public.meet_queue q
   WHERE q.identity <> v_me
     AND q.seen_at > now() - interval '30 minutes'
     AND (v_lang = '' OR q.lang = '' OR q.lang = v_lang)
     AND (v_topic = 'random'
          OR q.topic = 'random'
          OR string_to_array(q.topic, ',') && string_to_array(v_topic, ','))
     AND NOT (string_to_array(q.avoid, ',') @> ARRAY[v_me])
     AND NOT (string_to_array(v_avoid, ',') @> ARRAY[q.identity])
     AND NOT EXISTS (
       SELECT 1 FROM public.direct_threads dt
        WHERE dt.pair_key = least(v_me, q.identity) || '|' || greatest(v_me, q.identity)
     )
   ORDER BY cardinality(string_to_array(q.topic, ',') & string_to_array(v_topic, ',')) DESC,
            q.created_at ASC
   LIMIT 1;

  IF v_partner IS NOT NULL THEN
    -- Pairing = mutual consent for this topic: remember it on both sides
    -- (each identity keeps at most ONE sticky row, carrying THAT side's
    -- own interest list), drop both waiting rows and open THE room.
    DELETE FROM public.meet_recent WHERE identity IN (v_me, v_partner);
    INSERT INTO public.meet_recent (identity, other, topic)
    VALUES (v_me, v_partner, v_topic),
           (v_partner, v_me, v_partner_topic);
    DELETE FROM public.meet_queue WHERE identity IN (v_me, v_partner);

    INSERT INTO public.dm_approvals (approved_by, approved_for)
    VALUES (v_me, v_partner), (v_partner, v_me)
    ON CONFLICT DO NOTHING;

    -- Room label from the first interest: "Meet: music", not the list.
    v_result := public.get_or_create_direct_space(
      v_me, v_partner, 'Meet: ' || split_part(v_topic, ',', 1), NULL);
    IF coalesce(v_result->>'status', '') = 'open' AND v_result->'space' IS NOT NULL THEN
      RETURN jsonb_build_object(
        'status', 'matched', 'other', v_partner, 'space', v_result->'space',
        'mine', v_topic, 'theirs', v_partner_topic
      );
    END IF;
    -- Unreachable in practice (consent was just recorded in this same
    -- transaction) — but never leave a half-pair behind: undo the sticky
    -- rows so both sides simply keep waiting.
    DELETE FROM public.meet_recent WHERE identity IN (v_me, v_partner);
    RAISE EXCEPTION 'MATCH_FAILED';
  END IF;

  -- Waiting count = how many people I could actually be paired with
  -- (shared interest or wildcard, language-compatible), myself included —
  -- the client shows "you're first" at 1, same as before.
  SELECT count(*)::int INTO v_waiting
    FROM public.meet_queue q
   WHERE q.seen_at > now() - interval '30 minutes'
     AND (v_lang = '' OR q.lang = '' OR q.lang = v_lang)
     AND (v_topic = 'random'
          OR q.topic = 'random'
          OR string_to_array(q.topic, ',') && string_to_array(v_topic, ','));

  RETURN jsonb_build_object('status', 'waiting', 'waiting', v_waiting);
END;
$$;

-- 3. Keep the old signature alive as a wrapper so a client that has not
--    picked up the new build keeps working through the deploy window
--    (it simply ran with "any language"). The defaults MUST match the
--    original declaration exactly — CREATE OR REPLACE refuses to REMOVE
--    parameter defaults from an existing function (error 42P13).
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
BEGIN
  RETURN public.meet_join(p_me, p_topic, p_avoid, '');
END;
$$;

-- 4. Waiting counts per interest tag, for the topic picker ("🎵 Music · 3").
--    Aggregates only — this never exposes who is waiting, just how many.
CREATE OR REPLACE FUNCTION public.meet_pool_counts()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_object_agg(t.tag, t.n), '{}'::jsonb)
  FROM (
    SELECT trim(tag) AS tag, count(*)::int AS n
      FROM public.meet_queue q,
           LATERAL unnest(string_to_array(q.topic, ',')) AS tag
     WHERE q.seen_at > now() - interval '30 minutes'
       AND trim(tag) <> ''
     GROUP BY trim(tag)
  ) t;
$$;

REVOKE ALL ON FUNCTION public.meet_join(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meet_join(text, text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.meet_join(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meet_join(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.meet_pool_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.meet_pool_counts() TO anon, authenticated;
