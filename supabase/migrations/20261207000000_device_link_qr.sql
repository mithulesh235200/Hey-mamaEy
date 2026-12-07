-- QR device link (WhatsApp-Web-style "scan to open your chats here").
--
-- A device WITHOUT an identity shows a QR; a device WITH the identity scans
-- it and pushes its encrypted backup to the first device, which restores it
-- through the existing restoreFromPermanentKey() path. The manual permanent-
-- key entry stays exactly as it was — this is a second door, not a replacement.
--
-- Why a table: the transfer is a two-device handshake with no shared room,
-- so it needs a short-lived rendezvous point. Rows live 2 minutes and hold
-- ONLY ciphertext: the payload is ECDH-encrypted in the scanning browser
-- before upload, sealed to an ephemeral keypair whose private half never
-- leaves the linking device's memory. The QR carries public material only
-- (link id + public key) — a photographed code yields nothing.
--
-- Client RPCs:
--   create_device_link(p_link_id, p_owner_secret, p_desktop_pub) -> boolean
--   push_device_link_payload(p_link_id, p_payload) -> 'ok' | 'not_found' |
--       'expired' | 'already' | 'too_large' | 'rate_limited'
--   poll_device_link(p_link_id, p_owner_secret) -> {status: waiting|ready|expired}
--
-- Threat model (app-wide): Supabase is untrusted transport. Rows are opaque
-- to the server; the link id is 128 bits of randomness (the only handle the
-- QR carries); owner_secret never leaves the displaying device, so nobody
-- else can poll the payload out.

CREATE TABLE IF NOT EXISTS public.device_links (
  link_id text PRIMARY KEY,
  -- Random secret of the device SHOWING the QR; required to read a payload.
  owner_secret text NOT NULL,
  -- Ephemeral ECDH P-256 public key (JSON {x,y}) of the displaying device.
  desktop_pub text NOT NULL,
  -- ECDH+HKDF+AES-GCM ciphertext pushed by the scanning device. NULL until then.
  payload text,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Hard server-side deadline (client clocks don't count).
  expires_at timestamptz NOT NULL
);

ALTER TABLE public.device_links ENABLE ROW LEVEL SECURITY;

-- No policies: clients reach the table only through the SECURITY DEFINER
-- RPCs below (same posture as dm_requests).
REVOKE ALL ON public.device_links FROM anon, authenticated;
GRANT ALL ON public.device_links TO service_role;

-- Display side: open a link session. Idempotent per link_id (a collision
-- returns false and the client just draws a fresh code).
CREATE OR REPLACE FUNCTION public.create_device_link(
  p_link_id text,
  p_owner_secret text,
  p_desktop_pub text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link text := left(btrim(coalesce(p_link_id, '')), 64);
  v_secret text := left(btrim(coalesce(p_owner_secret, '')), 128);
  v_pub text := left(btrim(coalesce(p_desktop_pub, '')), 1024);
  v_n int;
BEGIN
  IF v_link !~ '^[A-Za-z0-9_-]{16,64}$'
     OR v_secret !~ '^[A-Za-z0-9_-]{16,128}$'
     OR length(v_pub) < 16 THEN
    RETURN false;
  END IF;

  -- Opportunistic sweep: every row dies with its 2-minute TTL anyway.
  DELETE FROM public.device_links WHERE expires_at < now();

  -- Hard cap on CONCURRENT links. The anon key is public, so a spammer can
  -- always call this; capping live rows (tiny, ~300 bytes each) keeps the
  -- table bounded no matter what, and legitimate traffic is a few dozen.
  IF (SELECT count(*) FROM public.device_links) >= 500 THEN
    RETURN false;
  END IF;

  INSERT INTO public.device_links (link_id, owner_secret, desktop_pub, expires_at)
  VALUES (v_link, v_secret, v_pub, now() + interval '120 seconds')
  ON CONFLICT (link_id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.create_device_link(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_device_link(text, text, text) TO anon, authenticated;

-- Scan side: deliver the encrypted payload. First writer wins (payload IS
-- NULL guard), so a raced fake fill can't overwrite a real one — it can only
-- force a retry with a fresh code, and only by having seen the QR.
CREATE OR REPLACE FUNCTION public.push_device_link_payload(
  p_link_id text,
  p_payload text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link text := left(btrim(coalesce(p_link_id, '')), 64);
  v_payload text := coalesce(p_payload, '');
  v_n int;
BEGIN
  IF v_link !~ '^[A-Za-z0-9_-]{16,64}$' THEN
    RETURN 'not_found';
  END IF;
  IF length(v_payload) < 2 OR length(v_payload) > 200000 THEN
    RETURN 'too_large';
  END IF;
  -- Per-link bucket: only a scanner that read the QR knows the id, so this
  -- throttles hammering of ONE link and can never touch anyone else.
  IF NOT public.bump_rate_limit('devlink:' || v_link, 30, 120) THEN
    RETURN 'rate_limited';
  END IF;

  UPDATE public.device_links
     SET payload = v_payload
   WHERE link_id = v_link
     AND payload IS NULL
     AND expires_at > now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 1 THEN
    RETURN 'ok';
  END IF;

  PERFORM 1 FROM public.device_links WHERE link_id = v_link;
  IF NOT FOUND THEN
    RETURN 'not_found';
  END IF;
  PERFORM 1 FROM public.device_links WHERE link_id = v_link AND expires_at <= now();
  IF FOUND THEN
    RETURN 'expired';
  END IF;
  RETURN 'already';
END;
$$;

REVOKE ALL ON FUNCTION public.push_device_link_payload(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.push_device_link_payload(text, text) TO anon, authenticated;

-- Display side: poll for the payload. The owner_secret gates the read, and a
-- wrong secret gets the SAME 'expired' answer as a missing row so the API
-- never leaks which link ids exist. Expiry deletes the row on sight.
CREATE OR REPLACE FUNCTION public.poll_device_link(
  p_link_id text,
  p_owner_secret text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_link text := left(btrim(coalesce(p_link_id, '')), 64);
  v_secret text := left(btrim(coalesce(p_owner_secret, '')), 128);
  v_row public.device_links%ROWTYPE;
BEGIN
  IF v_link !~ '^[A-Za-z0-9_-]{16,64}$' THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;

  SELECT * INTO v_row FROM public.device_links WHERE link_id = v_link;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;
  IF v_row.expires_at <= now() THEN
    DELETE FROM public.device_links WHERE link_id = v_link;
    RETURN jsonb_build_object('status', 'expired');
  END IF;
  IF v_row.owner_secret <> v_secret THEN
    RETURN jsonb_build_object('status', 'expired');
  END IF;
  IF v_row.payload IS NULL THEN
    RETURN jsonb_build_object('status', 'waiting');
  END IF;
  RETURN jsonb_build_object('status', 'ready', 'payload', v_row.payload);
END;
$$;

REVOKE ALL ON FUNCTION public.poll_device_link(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.poll_device_link(text, text) TO anon, authenticated;
