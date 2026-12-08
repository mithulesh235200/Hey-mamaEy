-- WhatsApp-style linked devices: every computer linked by QR can be listed
-- and logged out REMOTELY from the phone, because leaving a linked desktop
-- signed in indefinitely is not safe.
--
-- Model:
--   * The device that SHOWS the QR (the new computer) registers itself here
--     after a successful restore: a random 128-bit device_id, a human name
--     ("Chrome on Windows"), and owner_hash = PBKDF2-SHA256(access key,
--     150k, fixed salt). The phone derives the SAME hash from its own key,
--     so list/revoke work — and anyone who merely knows your MAMA-… identity
--     code (every chat partner does) cannot list or revoke your devices.
--   * The device_id itself is the capability for the poll: 128 bits of
--     randomness, known only to that device and this table.
--   * The linked device polls check_linked_device every 30s; when its row
--     says revoked it wipes its local identity (same path as "Erase identity").
--
-- Supabase sees only: device ids, display names, PBKDF2 verifiers, activity
-- timestamps. No keys, no tokens.
--
-- Client RPCs:
--   register_linked_device(p_user_id, p_device_id, p_device_name, p_owner_hash)
--       -> boolean  (LRU-evicts beyond 10 active devices per identity;
--                    opportunistic sweep of rows revoked >30 days ago)
--   list_linked_devices(p_user_id, p_owner_hash)
--       -> {device_id, device_name, created_at, last_seen_at}[]  (empty on
--          wrong hash — indistinguishable from "no devices", no oracle)
--   revoke_linked_device(p_user_id, p_device_id, p_owner_hash) -> boolean
--   check_linked_device(p_device_id) -> 'active' | 'revoked' | 'missing'
--       (rate-limited answer degrades to 'active' — a throttle can never
--        cause a wipe)

CREATE TABLE IF NOT EXISTS public.linked_devices (
  device_id text PRIMARY KEY,
  user_id text NOT NULL,
  device_name text NOT NULL,
  -- PBKDF2-SHA256 of the permanent access key (fixed salt, 150k iters).
  owner_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE INDEX IF NOT EXISTS linked_devices_user_active_idx
  ON public.linked_devices (user_id)
  WHERE revoked_at IS NULL;

ALTER TABLE public.linked_devices ENABLE ROW LEVEL SECURITY;

-- No policies: clients reach the table only through the SECURITY DEFINER
-- RPCs below (same posture as dm_requests / device_links).
REVOKE ALL ON public.linked_devices FROM anon, authenticated;
GRANT ALL ON public.linked_devices TO service_role;

CREATE OR REPLACE FUNCTION public.register_linked_device(
  p_user_id text,
  p_device_id text,
  p_device_name text,
  p_owner_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user text := left(btrim(coalesce(p_user_id, '')), 32);
  v_device text := left(btrim(coalesce(p_device_id, '')), 64);
  v_name text := left(btrim(coalesce(p_device_name, '')), 60);
  v_hash text := left(btrim(coalesce(p_owner_hash, '')), 128);
BEGIN
  IF v_user !~ '^[A-Za-z0-9_-]{8,32}$'
     OR v_device !~ '^[A-Za-z0-9_-]{16,64}$'
     OR v_hash !~ '^[A-Fa-f0-9]{64}$'
     OR length(v_name) < 1 THEN
    RETURN false;
  END IF;

  IF NOT public.bump_rate_limit('linkreg:' || v_user, 20, 3600) THEN
    RETURN false;
  END IF;

  -- Opportunistic cleanup: revoked rows only feed the list for 30 days.
  DELETE FROM public.linked_devices WHERE revoked_at < now() - interval '30 days';

  -- Hard cap on total rows (the anon key is public; rows are tiny). With the
  -- sweep above this only trips under abuse, and legitimate traffic is a
  -- handful of computers per identity.
  IF (SELECT count(*) FROM public.linked_devices) >= 5000 THEN
    RETURN false;
  END IF;

  -- Cap ACTIVE devices per identity at 10: evict the least recently seen so
  -- re-linking the same computer can never wedge registration.
  IF (SELECT count(*) FROM public.linked_devices
       WHERE user_id = v_user AND revoked_at IS NULL) >= 10 THEN
    UPDATE public.linked_devices
       SET revoked_at = now()
     WHERE device_id = (
       SELECT device_id FROM public.linked_devices
        WHERE user_id = v_user AND revoked_at IS NULL
        ORDER BY last_seen_at ASC
        LIMIT 1
     );
  END IF;

  INSERT INTO public.linked_devices (device_id, user_id, device_name, owner_hash)
  VALUES (v_device, v_user, v_name, v_hash)
  ON CONFLICT (device_id) DO UPDATE
    SET user_id = EXCLUDED.user_id,
        device_name = EXCLUDED.device_name,
        owner_hash = EXCLUDED.owner_hash,
        last_seen_at = now(),
        revoked_at = NULL;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.register_linked_device(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_linked_device(text, text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.list_linked_devices(
  p_user_id text,
  p_owner_hash text
)
RETURNS TABLE (
  device_id text,
  device_name text,
  created_at timestamptz,
  last_seen_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user text := left(btrim(coalesce(p_user_id, '')), 32);
  v_hash text := left(btrim(coalesce(p_owner_hash, '')), 128);
BEGIN
  -- Wrong shape OR wrong hash OR throttled all return the same empty set:
  -- knowing a user_id never reveals whether devices exist.
  IF v_user !~ '^[A-Za-z0-9_-]{8,32}$' OR v_hash !~ '^[A-Fa-f0-9]{64}$' THEN
    RETURN;
  END IF;
  IF NOT public.bump_rate_limit('linklist:' || v_user, 30, 60) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT linked_devices.device_id,
           linked_devices.device_name,
           linked_devices.created_at,
           linked_devices.last_seen_at
      FROM public.linked_devices
     WHERE linked_devices.user_id = v_user
       AND linked_devices.owner_hash = v_hash
       AND linked_devices.revoked_at IS NULL
     ORDER BY linked_devices.last_seen_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_linked_devices(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_linked_devices(text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.revoke_linked_device(
  p_user_id text,
  p_device_id text,
  p_owner_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user text := left(btrim(coalesce(p_user_id, '')), 32);
  v_device text := left(btrim(coalesce(p_device_id, '')), 64);
  v_hash text := left(btrim(coalesce(p_owner_hash, '')), 128);
  v_n int;
BEGIN
  IF v_user !~ '^[A-Za-z0-9_-]{8,32}$'
     OR v_device !~ '^[A-Za-z0-9_-]{16,64}$'
     OR v_hash !~ '^[A-Fa-f0-9]{64}$' THEN
    RETURN false;
  END IF;
  IF NOT public.bump_rate_limit('linkrev:' || v_device, 20, 60) THEN
    RETURN false;
  END IF;

  UPDATE public.linked_devices
     SET revoked_at = now()
   WHERE linked_devices.user_id = v_user
     AND linked_devices.device_id = v_device
     AND linked_devices.owner_hash = v_hash
     AND linked_devices.revoked_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_linked_device(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.revoke_linked_device(text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_linked_device(
  p_device_id text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_device text := left(btrim(coalesce(p_device_id, '')), 64);
  v_row public.linked_devices%ROWTYPE;
BEGIN
  IF v_device !~ '^[A-Za-z0-9_-]{16,64}$' THEN
    RETURN 'missing';
  END IF;

  -- Throttle answers 'active' (fail-safe): rate limiting must never be
  -- mistakable for a revocation, or a noisy network could log you out.
  IF NOT public.bump_rate_limit('linkchk:' || v_device, 60, 60) THEN
    RETURN 'active';
  END IF;

  SELECT * INTO v_row FROM public.linked_devices WHERE device_id = v_device;
  IF NOT FOUND THEN
    RETURN 'missing';
  END IF;
  IF v_row.revoked_at IS NOT NULL THEN
    RETURN 'revoked';
  END IF;

  UPDATE public.linked_devices
     SET last_seen_at = now()
   WHERE linked_devices.device_id = v_device;
  RETURN 'active';
END;
$$;

REVOKE ALL ON FUNCTION public.check_linked_device(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_linked_device(text) TO anon, authenticated;
