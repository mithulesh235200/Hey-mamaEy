-- Gap #9: approval to join (WhatsApp-style host approval).
--
-- The owner flips spaces.require_approval. New joiners then fail the
-- get_space_by_code check-join gate with SPACE_JOIN_PENDING until the
-- host approves their request in space_join_requests. Existing members
-- and the owner are never gated (same shape as the is_locked check).

ALTER TABLE public.spaces
  ADD COLUMN IF NOT EXISTS require_approval boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.space_join_requests (
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'declined')),
  display_name text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  PRIMARY KEY (space_id, user_id)
);

-- RPC-only access, same posture as messages: RLS on with no policies and
-- direct grants revoked; everything goes through SECURITY DEFINER functions.
ALTER TABLE public.space_join_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.space_join_requests FROM PUBLIC, anon, authenticated;

-- ---------- owner switch (ticket-gated like set_space_lock) ----------
DROP FUNCTION IF EXISTS public.set_space_join_approval(text, text, boolean, uuid);

CREATE FUNCTION public.set_space_join_approval(
  p_code text,
  p_owner_id text,
  p_require boolean DEFAULT false,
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
BEGIN
  SELECT * INTO v_space FROM public.spaces s WHERE s.code = btrim(p_code);
  IF NOT FOUND OR v_space.owner_id IS DISTINCT FROM v_uid THEN
    RETURN false;
  END IF;
  IF NOT public.consume_admin_ticket(p_ticket, p_code, v_uid, 'set_approval') THEN
    RAISE EXCEPTION 'ADMIN_TICKET_REQUIRED';
  END IF;
  UPDATE public.spaces SET require_approval = coalesce(p_require, false)
  WHERE id = v_space.id;
  RETURN FOUND;
END;
$$;

-- ---------- requester: ask to join (returns status + space name) ----------
DROP FUNCTION IF EXISTS public.request_join(text, text, text, text);

CREATE FUNCTION public.request_join(
  p_code text,
  p_user_id text,
  p_display_name text DEFAULT NULL,
  p_password_hash text DEFAULT NULL
)
RETURNS TABLE (join_status text, space_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := left(btrim(coalesce(p_user_id, '')), 64);
  v_space public.spaces%ROWTYPE;
  v_status text;
BEGIN
  IF v_uid = '' THEN
    RAISE EXCEPTION 'A user id is required';
  END IF;
  SELECT * INTO v_space FROM public.spaces s WHERE s.code = btrim(p_code);
  IF NOT FOUND
     OR (v_space.expires_at IS NOT NULL AND v_space.expires_at <= now()) THEN
    RETURN;
  END IF;
  -- Same password gate as get_space_by_code: a join attempt already proved
  -- the password (it fails before the approval check), but re-verify here
  -- because this RPC is callable directly.
  IF v_space.password_hash IS NOT NULL THEN
    IF nullif(btrim(coalesce(p_password_hash, '')), '') IS NULL THEN
      RAISE EXCEPTION 'SPACE_PASSWORD_REQUIRED';
    ELSIF v_space.password_hash <> btrim(p_password_hash) THEN
      RAISE EXCEPTION 'SPACE_PASSWORD_INVALID';
    END IF;
  END IF;
  -- Kicked users stay out.
  IF EXISTS (
    SELECT 1 FROM public.space_bans b
    WHERE b.space_id = v_space.id AND b.banned_user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'SPACE_USER_BANNED';
  END IF;
  -- Owner and current members need no request.
  IF v_space.owner_id IS DISTINCT FROM v_uid AND EXISTS (
    SELECT 1 FROM public.space_members m
    WHERE m.space_id = v_space.id AND m.user_id = v_uid
  ) THEN
    RETURN QUERY SELECT 'approved'::text, v_space.name;
    RETURN;
  END IF;
  IF v_space.owner_id IS NOT DISTINCT FROM v_uid THEN
    RETURN QUERY SELECT 'approved'::text, v_space.name;
    RETURN;
  END IF;
  -- Approval switched off (or never on): straight in.
  IF NOT v_space.require_approval THEN
    RETURN QUERY SELECT 'approved'::text, v_space.name;
    RETURN;
  END IF;
  -- Ask. A previously declined user may ask again; an approved request is
  -- never downgraded.
  INSERT INTO public.space_join_requests (space_id, user_id, display_name)
  VALUES (
    v_space.id,
    v_uid,
    left(nullif(btrim(coalesce(p_display_name, '')), ''), 40)
  )
  ON CONFLICT (space_id, user_id) DO UPDATE
    SET status = 'pending',
        requested_at = now(),
        responded_at = NULL,
        display_name = coalesce(
          EXCLUDED.display_name, public.space_join_requests.display_name)
    WHERE public.space_join_requests.status <> 'approved'
  RETURNING public.space_join_requests.status INTO v_status;

  IF v_status IS NULL THEN
    SELECT r.status INTO v_status
    FROM public.space_join_requests r
    WHERE r.space_id = v_space.id AND r.user_id = v_uid;
  END IF;
  RETURN QUERY SELECT coalesce(v_status, 'pending')::text, v_space.name;
END;
$$;

-- ---------- requester: poll my status (code-based, no password needed) ----------
DROP FUNCTION IF EXISTS public.get_join_status(text, text);

CREATE FUNCTION public.get_join_status(p_code text, p_user_id text)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := left(btrim(coalesce(p_user_id, '')), 64);
  v_space public.spaces%ROWTYPE;
  v_status text;
BEGIN
  IF v_uid = '' THEN
    RETURN 'none';
  END IF;
  SELECT * INTO v_space FROM public.spaces s WHERE s.code = btrim(p_code);
  IF NOT FOUND
     OR (v_space.expires_at IS NOT NULL AND v_space.expires_at <= now()) THEN
    RETURN 'none';
  END IF;
  IF v_space.owner_id IS DISTINCT FROM v_uid AND EXISTS (
    SELECT 1 FROM public.space_members m
    WHERE m.space_id = v_space.id AND m.user_id = v_uid
  ) THEN
    RETURN 'approved';
  END IF;
  IF NOT v_space.require_approval THEN
    RETURN 'approved';
  END IF;
  SELECT r.status INTO v_status
  FROM public.space_join_requests r
  WHERE r.space_id = v_space.id AND r.user_id = v_uid;
  RETURN coalesce(v_status, 'none');
END;
$$;

-- ---------- owner: list pending requests ----------
DROP FUNCTION IF EXISTS public.list_join_requests(text, text);

CREATE FUNCTION public.list_join_requests(p_code text, p_owner_id text)
RETURNS TABLE (user_id text, display_name text, requested_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_space public.spaces%ROWTYPE;
BEGIN
  SELECT * INTO v_space FROM public.spaces s WHERE s.code = btrim(p_code);
  IF NOT FOUND OR v_space.owner_id IS DISTINCT FROM
     left(btrim(coalesce(p_owner_id, '')), 64) THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT r.user_id, r.display_name, r.requested_at
    FROM public.space_join_requests r
    WHERE r.space_id = v_space.id AND r.status = 'pending'
    ORDER BY r.requested_at;
END;
$$;

-- ---------- owner: approve / decline (ticket-gated like kick) ----------
DROP FUNCTION IF EXISTS public.respond_join_request(text, text, text, boolean, uuid);

CREATE FUNCTION public.respond_join_request(
  p_code text,
  p_owner_id text,
  p_target_user_id text,
  p_accept boolean DEFAULT false,
  p_ticket uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := left(btrim(coalesce(p_owner_id, '')), 64);
  v_target text := left(btrim(coalesce(p_target_user_id, '')), 64);
  v_space public.spaces%ROWTYPE;
BEGIN
  IF v_target = '' THEN
    RAISE EXCEPTION 'A user id is required';
  END IF;
  SELECT * INTO v_space FROM public.spaces s WHERE s.code = btrim(p_code);
  IF NOT FOUND OR v_space.owner_id IS DISTINCT FROM v_uid THEN
    RETURN false;
  END IF;
  IF NOT public.consume_admin_ticket(p_ticket, p_code, v_uid, 'respond_join') THEN
    RAISE EXCEPTION 'ADMIN_TICKET_REQUIRED';
  END IF;
  UPDATE public.space_join_requests r
  SET status = CASE WHEN coalesce(p_accept, false)
                    THEN 'approved' ELSE 'declined' END,
      responded_at = now()
  WHERE r.space_id = v_space.id AND r.user_id = v_target
    AND r.status = 'pending';
  RETURN FOUND;
END;
$$;

-- ---------- get_space_by_code: + require_approval column & join gate ----------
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
  require_approval boolean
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
    v_row.retention, v_row.require_approval;
END;
$$;

REVOKE ALL ON FUNCTION public.get_space_by_code(text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_space_by_code(text, text, text, boolean)
  TO anon, authenticated;

REVOKE ALL ON FUNCTION public.set_space_join_approval(text, text, boolean, uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_space_join_approval(text, text, boolean, uuid)
  TO anon, authenticated;
REVOKE ALL ON FUNCTION public.request_join(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_join(text, text, text, text)
  TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_join_status(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_join_status(text, text)
  TO anon, authenticated;
REVOKE ALL ON FUNCTION public.list_join_requests(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_join_requests(text, text)
  TO anon, authenticated;
REVOKE ALL ON FUNCTION public.respond_join_request(text, text, text, boolean, uuid)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_join_request(text, text, text, boolean, uuid)
  TO anon, authenticated;
