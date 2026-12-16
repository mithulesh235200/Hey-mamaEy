-- Quiet hours for PUSH: each device stores a daily window (start/end in
-- its own wall-clock time + the UTC offset it synced with) on its own
-- push_tokens row, and every push-sending edge function skips tokens
-- whose window is active right now. The client sends the window with the
-- same set_push_mutes call the mute map already rides on (lib/push.ts),
-- so 🔕 (mute) and 🌙 (quiet hours) both hold while the app is closed.
--
-- get_space_push_tokens gains a `quiet_hours` output column. DROP + CREATE
-- (not CREATE OR REPLACE): return-shape changes break PostgREST's cached
-- signature (PGRST203). Service-role only — no client types affected.

ALTER TABLE public.push_tokens
  ADD COLUMN IF NOT EXISTS quiet_hours jsonb;

DROP FUNCTION IF EXISTS public.get_space_push_tokens(uuid, text);

CREATE FUNCTION public.get_space_push_tokens(
  p_space_id uuid,
  p_exclude_user_id text
)
RETURNS TABLE (
  user_id text,
  token text,
  platform text,
  muted_until jsonb,
  quiet_hours jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT t.user_id, t.token, t.platform, t.muted_until, t.quiet_hours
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

-- The client now sends its quiet-hours window alongside the mute map.
DROP FUNCTION IF EXISTS public.set_push_mutes(text, text, jsonb);

CREATE FUNCTION public.set_push_mutes(
  p_user_id text,
  p_token text,
  p_muted_until jsonb,
  p_quiet_hours jsonb DEFAULT NULL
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
  -- A mute map is a handful of space codes; the quiet window is 4 small
  -- fields. Anything huge is garbage.
  IF (p_muted_until IS NOT NULL AND pg_column_size(p_muted_until) > 8192)
     OR (p_quiet_hours IS NOT NULL AND pg_column_size(p_quiet_hours) > 1024) THEN
    RAISE EXCEPTION 'Push preference payload too large';
  END IF;
  UPDATE public.push_tokens
  SET muted_until = coalesce(p_muted_until, '{}'::jsonb),
      quiet_hours = coalesce(p_quiet_hours, '{}'::jsonb),
      updated_at = now()
  WHERE user_id = left(btrim(p_user_id), 64)
    AND token = left(btrim(p_token), 1024);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_push_mutes(text, text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_push_mutes(text, text, jsonb, jsonb)
  TO anon, authenticated;
