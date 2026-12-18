-- Gap #13: Slow mode — the owner limits how often MEMBERS may post
-- (WhatsApp/Telegram style). Off by default; when on, each member may send
-- one message per `slow_mode_seconds` window. The owner is never limited
-- (there is no admin role in this schema — owner-only, exactly like
-- is_readonly's `v_author_id <> v_owner` bypass).
--
-- Enforcement lives in send_space_message, next to the existing readonly
-- gate, so a hacked client cannot bypass it. Blocked attempts raise
-- `SLOW_MODE <seconds>` (remaining wait) BEFORE bump_rate_limit, so a
-- throttled send never burns the 30/60 rate budget.

-- 1) Column -------------------------------------------------------------
ALTER TABLE public.spaces
  ADD COLUMN IF NOT EXISTS slow_mode_seconds int NOT NULL DEFAULT 0;

-- 2) Owner setter (clone of set_space_readonly, ticket-gated) -----------
CREATE OR REPLACE FUNCTION public.set_space_slow_mode(
  p_code text,
  p_owner_id text,
  p_seconds integer DEFAULT 0,
  p_ticket uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := left(btrim(coalesce(p_owner_id, '')), 64);
  v_space public.spaces%ROWTYPE;
  v_seconds int := greatest(0, least(coalesce(p_seconds, 0), 86400));
BEGIN
  SELECT * INTO v_space FROM public.spaces s WHERE s.code = btrim(p_code);
  IF NOT FOUND OR v_space.owner_id IS DISTINCT FROM v_uid THEN
    RETURN false;
  END IF;
  IF NOT public.consume_admin_ticket(p_ticket, p_code, v_uid, 'set_slow_mode') THEN
    RAISE EXCEPTION 'ADMIN_TICKET_REQUIRED';
  END IF;
  UPDATE public.spaces SET slow_mode_seconds = v_seconds
  WHERE id = v_space.id;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.set_space_slow_mode(text, text, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_space_slow_mode(text, text, integer, uuid)
  TO anon, authenticated;

-- 3) get_space_by_code: + slow_mode_seconds column ----------------------
-- Output columns can't be added in place (PGRST203 / 42P13): DROP + CREATE
-- exactly like 20261217000000 did for require_approval.
DROP FUNCTION IF EXISTS public.get_space_by_code(text, text, text, boolean);

CREATE FUNCTION public.get_space_by_code(
  p_code text,
  p_password_hash text DEFAULT NULL,
  p_user_id text DEFAULT NULL,
  p_check_join boolean DEFAULT false
)
RETURNS TABLE (
  id uuid,
  name text,
  code text,
  created_at timestamptz,
  owner_id text,
  has_password boolean,
  is_locked boolean,
  is_readonly boolean,
  last_activity_at timestamptz,
  expires_at timestamptz,
  pinned_message_id uuid,
  retention text,
  require_approval boolean,
  slow_mode_seconds integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.spaces%ROWTYPE;
  v_uid text := left(btrim(coalesce(p_user_id, '')), 64);
BEGIN
  SELECT * INTO v_row FROM public.spaces s WHERE s.code = btrim(p_code);
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF v_row.expires_at IS NOT NULL AND v_row.expires_at <= now() THEN
    RETURN;
  END IF;
  IF v_row.password_hash IS NOT NULL THEN
    IF nullif(btrim(coalesce(p_password_hash, '')), '') IS NULL THEN
      RAISE EXCEPTION 'SPACE_PASSWORD_REQUIRED';
    ELSIF v_row.password_hash <> btrim(p_password_hash) THEN
      RAISE EXCEPTION 'SPACE_PASSWORD_INVALID';
    END IF;
  END IF;
  -- Kicked users stay out even with the right code + password.
  IF v_uid <> '' AND EXISTS (
    SELECT 1 FROM public.space_bans b
    WHERE b.space_id = v_row.id AND b.banned_user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'SPACE_USER_BANNED';
  END IF;
  -- Locked rooms admit only the owner + existing members (checked at join
  -- time; normal reads/writes pass p_check_join=false so members are never
  -- locked out).
  IF coalesce(p_check_join, false) AND v_row.is_locked THEN
    IF v_uid = '' OR (v_uid <> v_row.owner_id AND NOT EXISTS (
      SELECT 1 FROM public.space_members m
      WHERE m.space_id = v_row.id AND m.user_id = v_uid
    )) THEN
      RAISE EXCEPTION 'SPACE_LOCKED';
    END IF;
  END IF;
  -- Approval rooms admit the owner, existing members and anyone the host
  -- already approved; everyone else must wait (same join-time-only shape
  -- as the lock above).
  IF coalesce(p_check_join, false) AND v_row.require_approval THEN
    IF v_uid = '' OR (v_uid <> v_row.owner_id AND NOT EXISTS (
      SELECT 1 FROM public.space_members m
      WHERE m.space_id = v_row.id AND m.user_id = v_uid
    ) AND NOT EXISTS (
      SELECT 1 FROM public.space_join_requests r
      WHERE r.space_id = v_row.id AND r.user_id = v_uid
        AND r.status = 'approved'
    )) THEN
      RAISE EXCEPTION 'SPACE_JOIN_PENDING';
    END IF;
  END IF;
  RETURN QUERY SELECT v_row.id, v_row.name, v_row.code, v_row.created_at,
    v_row.owner_id, (v_row.password_hash IS NOT NULL),
    v_row.is_locked, v_row.is_readonly,
    v_row.last_activity_at, v_row.expires_at, v_row.pinned_message_id,
    v_row.retention, v_row.require_approval,
    coalesce(v_row.slow_mode_seconds, 0);
END;
$$;

REVOKE ALL ON FUNCTION public.get_space_by_code(text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_space_by_code(text, text, text, boolean)
  TO anon, authenticated;

-- 4) send_space_message: slow-mode gate ---------------------------------
-- Same signature as 20261125000000 (15 args) — DROP both older signatures
-- first so a re-push stays a no-op instead of failing with 42723.
DROP FUNCTION IF EXISTS public.send_space_message(
  text, text, text, text, text, text, text, bigint, text, boolean, text, text, uuid, uuid
);
DROP FUNCTION IF EXISTS public.send_space_message(
  text, text, text, text, text, text, text, bigint, text, boolean, text, text, uuid, uuid, boolean
);

CREATE FUNCTION public.send_space_message(
  p_code text,
  p_author_id text,
  p_author_name text,
  p_kind text,
  p_text text DEFAULT NULL,
  p_data_url text DEFAULT NULL,
  p_file_name text DEFAULT NULL,
  p_file_size bigint DEFAULT NULL,
  p_mime_type text DEFAULT NULL,
  p_forwarded boolean DEFAULT false,
  p_password_hash text DEFAULT NULL,
  p_sig text DEFAULT NULL,
  p_reply_to uuid DEFAULT NULL,
  p_thread_parent_id uuid DEFAULT NULL,
  p_view_once boolean DEFAULT false
)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_row public.messages;
  v_author_id text := left(coalesce(nullif(btrim(coalesce(p_author_id, '')), ''), 'ANON'), 64);
  v_kind text := btrim(coalesce(p_kind, ''));
  v_owner text;
  v_readonly boolean;
  v_slow int := 0;
  v_wait numeric;
  v_sig text := nullif(btrim(coalesce(p_sig, '')), '');
  v_reply uuid := p_reply_to;
  v_thread uuid := p_thread_parent_id;
  v_view_once boolean := coalesce(p_view_once, false);
BEGIN
  IF v_kind NOT IN ('text', 'image', 'video', 'audio', 'file') THEN
    RAISE EXCEPTION 'Invalid message kind';
  END IF;
  IF coalesce(char_length(coalesce(p_text, '')), 0) > 20000 THEN
    RAISE EXCEPTION 'Message text too long';
  END IF;
  -- 18.1M: old 18M cap + room for the fixed E2E wire overhead (~60 chars).
  IF p_data_url IS NOT NULL AND char_length(p_data_url) > 18100000 THEN
    RAISE EXCEPTION 'Attachment too large';
  END IF;
  IF p_file_size IS NOT NULL AND p_file_size > 20000000 THEN
    RAISE EXCEPTION 'File too large';
  END IF;
  IF v_sig IS NOT NULL AND char_length(v_sig) > 256 THEN
    RAISE EXCEPTION 'Invalid signature';
  END IF;
  -- View-once is a photo/video feature only (and the payload must fit the
  -- inline cap above — see MAX_VIEW_ONCE_DATA_URL_CHARS in ChatPanel).
  IF v_view_once AND v_kind NOT IN ('image', 'video') THEN
    RAISE EXCEPTION 'VIEW_ONCE_KIND';
  END IF;
  SELECT s.id INTO v_id FROM public.get_space_by_code(p_code, p_password_hash, p_author_id, false) s;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Space not found';
  END IF;
  -- Relations must point at messages in THIS space; anything else is dropped
  -- rather than trusted (a caller can't use this to link across rooms).
  IF v_reply IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.messages m WHERE m.id = v_reply AND m.space_id = v_id
  ) THEN
    v_reply := NULL;
  END IF;
  IF v_thread IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.messages m WHERE m.id = v_thread AND m.space_id = v_id
  ) THEN
    v_thread := NULL;
  END IF;
  SELECT s.owner_id, s.is_readonly, coalesce(s.slow_mode_seconds, 0)
    INTO v_owner, v_readonly, v_slow
  FROM public.spaces s WHERE s.id = v_id;
  IF coalesce(v_readonly, false) AND v_author_id <> v_owner THEN
    RAISE EXCEPTION 'SPACE_READ_ONLY';
  END IF;
  -- Slow mode (gap #13): members wait `slow_mode_seconds` between sends;
  -- the owner is never throttled. Raise with the REMAINING seconds so the
  -- client can show a live countdown. Before bump_rate_limit so a blocked
  -- attempt doesn't consume the 30/60 budget.
  IF coalesce(v_slow, 0) > 0 AND v_author_id <> v_owner THEN
    SELECT ceil(extract(epoch from
             max(m.created_at) + make_interval(secs => v_slow) - now()))
      INTO v_wait
      FROM public.messages m
     WHERE m.space_id = v_id
       AND m.author_id = v_author_id
       AND m.created_at > now() - make_interval(secs => v_slow);
    IF coalesce(v_wait, 0) > 0 THEN
      RAISE EXCEPTION 'SLOW_MODE %', v_wait;
    END IF;
  END IF;
  -- Rate limit after the gates so only actual sends consume budget.
  IF NOT public.bump_rate_limit('send:' || v_id::text || ':' || v_author_id, 30, 60) THEN
    RAISE EXCEPTION 'RATE_LIMITED';
  END IF;
  INSERT INTO public.messages
    (space_id, author_id, author_name, kind, text, data_url, file_name, file_size,
     mime_type, forwarded, sig, reply_to, thread_parent_id, view_once, viewed_by)
  VALUES
    (v_id, v_author_id, left(coalesce(nullif(btrim(p_author_name), ''), 'Anonymous'), 40),
     v_kind, p_text, p_data_url, p_file_name, p_file_size, p_mime_type,
     coalesce(p_forwarded, false), v_sig, v_reply, v_thread, v_view_once, '{}')
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.send_space_message(
  text, text, text, text, text, text, text, bigint, text, boolean, text, text, uuid, uuid, boolean
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_space_message(
  text, text, text, text, text, text, text, bigint, text, boolean, text, text, uuid, uuid, boolean
) TO anon, authenticated;
