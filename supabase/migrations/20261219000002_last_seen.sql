-- Gap L: online / last seen. The realtime presence channel already answers
-- "is this person in the chat RIGHT NOW"; this stamp answers "when did I
-- last see them" once they go offline — across reloads and devices, which a
-- local-only timer can never do (their own client writes it while they are
-- still connected, we read it after they leave).
--
-- Lives on the existing user_profiles row (same table as the synced profile
-- photo) so one upsert covers both. The table keeps NO policies: clients
-- only reach it through the SECURITY DEFINER RPCs below.

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Our own heartbeat. Called at most ~once a minute per device (client-side
-- throttle) and once when the tab is hidden/closed, so the write volume is
-- one tiny upsert per active user per minute.
CREATE OR REPLACE FUNCTION public.touch_last_seen(p_user_id text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := left(btrim(coalesce(p_user_id, '')), 64);
BEGIN
  IF v_uid = '' THEN
    RAISE EXCEPTION 'A user id is required';
  END IF;
  INSERT INTO public.user_profiles (user_id, last_seen_at, updated_at)
  VALUES (v_uid, now(), now())
  ON CONFLICT (user_id) DO UPDATE
    SET last_seen_at = now(), updated_at = now();
  RETURN true;
END;
$$;

-- Batch fetch for the chat header / chat info screen (same shape as
-- get_user_profile_photos). People with no row simply return no row.
CREATE OR REPLACE FUNCTION public.get_last_seen(p_user_ids text[])
RETURNS TABLE (user_id text, last_seen_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.last_seen_at
  FROM public.user_profiles p
  WHERE p.user_id = ANY (
    SELECT left(btrim(coalesce(x, '')), 64)
    FROM unnest(coalesce(p_user_ids, ARRAY[]::text[])) AS x
  )
    AND p.user_id <> '';
$$;

REVOKE ALL ON FUNCTION public.touch_last_seen(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.touch_last_seen(text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_last_seen(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_last_seen(text[]) TO anon, authenticated;
