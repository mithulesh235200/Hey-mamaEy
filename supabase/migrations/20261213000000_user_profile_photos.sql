-- My profile photo: YOUR picture for YOUR identity, stored server-side so
-- every friend sees it in their chat list — the opposite of the device-local
-- contact photos (contactPhotos.ts), which never leave the phone that made
-- them. The synced copy always wins; a device-local photo stays as the
-- fallback until the friend sets their own.
--
-- Reads happen through the SECURITY DEFINER RPC below (any user may read a
-- photo — that is the whole point), so the table itself keeps NO policies:
-- anon has no table privileges at all and can only reach it via the RPCs.

CREATE TABLE IF NOT EXISTS public.user_profiles (
  user_id TEXT PRIMARY KEY,
  photo TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_profiles FROM anon, authenticated;
GRANT ALL ON public.user_profiles TO service_role;

-- Set (photo = NULL clears it) our own profile photo. The client sends a
-- 256px JPEG dataURL (~15–25 KB); anything bigger or not an image is refused.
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
    DELETE FROM public.user_profiles WHERE user_id = v_uid;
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

-- Batch fetch: one round trip for the whole chat list (same shape as
-- get_identity_keys). People with no photo simply return no row.
CREATE OR REPLACE FUNCTION public.get_user_profile_photos(p_user_ids text[])
RETURNS TABLE (user_id text, photo text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.user_id, p.photo
  FROM public.user_profiles p
  WHERE p.photo IS NOT NULL
    AND p.user_id = ANY (
      SELECT upper(btrim(x))
      FROM unnest(coalesce(p_user_ids, ARRAY[]::text[])) AS x
    );
$$;

REVOKE ALL ON FUNCTION public.set_user_profile_photo(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_user_profile_photo(text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_user_profile_photos(text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_profile_photos(text[]) TO anon, authenticated;
