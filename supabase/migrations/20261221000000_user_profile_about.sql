-- Profile "About" line (WhatsApp-style): a short status on YOUR identity
-- that every friend sees on your chat's info screen. It lives beside the
-- synced photo in user_profiles and follows the exact same privacy model —
-- the table keeps NO policies, anon has no table privileges, and reads and
-- writes happen only through the SECURITY DEFINER RPCs below.

ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS about TEXT;

-- Set (empty/NULL clears it) our own About line. Hard cap of 140
-- characters, matching WhatsApp's About limit; anything longer is trimmed.
CREATE OR REPLACE FUNCTION public.set_user_profile_about(
  p_user_id text,
  p_about text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := left(btrim(coalesce(p_user_id, '')), 64);
  v_about text := left(btrim(coalesce(p_about, '')), 140);
BEGIN
  IF v_uid = '' THEN
    RAISE EXCEPTION 'A user id is required';
  END IF;
  IF v_about = '' THEN
    -- Clearing the line must NOT delete the row: the photo lives there too.
    UPDATE public.user_profiles SET about = NULL, updated_at = now() WHERE user_id = v_uid;
    RETURN true;
  END IF;
  INSERT INTO public.user_profiles (user_id, about, updated_at)
  VALUES (v_uid, v_about, now())
  ON CONFLICT (user_id) DO UPDATE
    SET about = EXCLUDED.about, updated_at = now();
  RETURN true;
END;
$$;

-- Removing the photo used to DELETE the row outright, which would take a
-- live About line down with it. Null the photo instead, then drop the row
-- only when nothing is left to remember.
CREATE OR REPLACE FUNCTION public.set_user_profile_photo(
  p_user_id text,
  p_photo text
)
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
  IF p_photo IS NULL THEN
    UPDATE public.user_profiles SET photo = NULL, updated_at = now() WHERE user_id = v_uid;
    DELETE FROM public.user_profiles WHERE user_id = v_uid AND photo IS NULL AND about IS NULL;
    RETURN true;
  END IF;
  IF char_length(p_photo) > 200000 THEN
    RAISE EXCEPTION 'PROFILE_PHOTO_TOO_LARGE';
  END IF;
  IF p_photo NOT LIKE 'data:image/%' THEN
    RAISE EXCEPTION 'PROFILE_PHOTO_INVALID';
  END IF;
  INSERT INTO public.user_profiles (user_id, photo, updated_at)
  VALUES (v_uid, p_photo, now())
  ON CONFLICT (user_id) DO UPDATE
    SET photo = EXCLUDED.photo, updated_at = now();
  RETURN true;
END;
$$;

-- Batch fetch, same shape and cadence as get_user_profile_photos: one round
-- trip for a whole chat list. People with no About simply return no row.
CREATE OR REPLACE FUNCTION public.get_user_profile_abouts(p_user_ids text[])
RETURNS TABLE (user_id text, about text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.about
  FROM public.user_profiles p
  WHERE p.about IS NOT NULL
    AND p.user_id = ANY (
      SELECT upper(btrim(x))
      FROM unnest(coalesce(p_user_ids, ARRAY[]::text[])) AS x
    );
$$;

REVOKE ALL ON FUNCTION public.set_user_profile_about(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_user_profile_about(text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.set_user_profile_photo(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_user_profile_photo(text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_user_profile_abouts(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_profile_abouts(text[]) TO anon, authenticated;
