-- Device-local chat mutes for PUSH: the app mirrors its localStorage mute
-- map onto its own push_tokens row (space code -> epoch-ms expiry), and
-- push-on-message skips tokens whose mute for the incoming space is still
-- active. Mutes stay device-local in the app; this column only tells the
-- SERVER which spaces this device asked us to silence, so a muted chat
-- never buzzes while the app is closed (the in-app chime already honours
-- mutes — this closes the background-push hole).
--
-- get_space_push_tokens gains a `muted_until` output column. DROP + CREATE
-- (not CREATE OR REPLACE): return-shape changes break PostgREST's cached
-- signature (PGRST203). Service-role only — no client types affected.

ALTER TABLE public.push_tokens
  ADD COLUMN IF NOT EXISTS muted_until jsonb NOT NULL DEFAULT '{}'::jsonb;

DROP FUNCTION IF EXISTS public.get_space_push_tokens(uuid, text);

CREATE FUNCTION public.get_space_push_tokens(
  p_space_id uuid,
  p_exclude_user_id text
)
RETURNS TABLE (user_id text, token text, platform text, muted_until jsonb)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT t.user_id, t.token, t.platform, t.muted_until
  FROM public.push_tokens t
  WHERE t.user_id <> btrim(p_exclude_user_id)
    AND (
      EXISTS (
        SELECT 1 FROM public.spaces s
        WHERE s.id = p_space_id AND s.owner_id IS NOT NULL AND s.owner_id = t.user_id
      )
      OR EXISTS (
        SELECT 1 FROM public.messages m
        WHERE m.space_id = p_space_id AND m.author_id = t.user_id
      )
    );
$$;

REVOKE ALL ON FUNCTION public.get_space_push_tokens(uuid, text) FROM PUBLIC;

-- Client mirror: each device writes ITS mute map onto ITS own token row.
-- Anonymous-friendly (same grant as register_push_token) — a row can only
-- be touched by presenting the same user_id + token that was registered.
CREATE OR REPLACE FUNCTION public.set_push_mutes(
  p_user_id text,
  p_token text,
  p_muted_until jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF btrim(coalesce(p_user_id, '')) = '' OR btrim(coalesce(p_token, '')) = '' THEN
    RETURN false;
  END IF;
  -- A mute map is a handful of space codes; anything huge is garbage.
  IF p_muted_until IS NOT NULL AND pg_column_size(p_muted_until) > 8192 THEN
    RAISE EXCEPTION 'Mute map too large';
  END IF;
  UPDATE public.push_tokens
  SET muted_until = coalesce(p_muted_until, '{}'::jsonb),
      updated_at = now()
  WHERE user_id = left(btrim(p_user_id), 64)
    AND token = left(btrim(p_token), 1024);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_push_mutes(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_push_mutes(text, text, jsonb)
  TO anon, authenticated;
