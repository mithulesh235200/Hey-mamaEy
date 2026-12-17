-- Mention-only rooms (gap #10): each device mirrors the rooms it wants
-- held back for @mentions only (plus its display name, so the sender can
-- spot "@Name") onto its own push_tokens row. The push edge function then
-- drops tokens whose mention-only room got a message that pings nobody —
-- exactly like mute (muted_until), quiet hours (quiet_hours) and the
-- blocklist (blocked_authors) already do. In-app sound/popups gate the
-- same way client-side; this closes the background-push hole.
--
-- get_space_push_tokens gains `mention_only` + `display_name` output
-- columns. DROP + CREATE (not CREATE OR REPLACE): return-shape changes
-- break PostgREST's cached signature (PGRST203). Service-role only — no
-- client types.

ALTER TABLE public.push_tokens
  ADD COLUMN IF NOT EXISTS mention_only jsonb;

ALTER TABLE public.push_tokens
  ADD COLUMN IF NOT EXISTS display_name text;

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
  quiet_hours jsonb,
  blocked_authors jsonb,
  mention_only jsonb,
  display_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT t.user_id, t.token, t.platform, t.muted_until, t.quiet_hours,
         t.blocked_authors, t.mention_only, t.display_name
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

-- The client mirrors ITS mention-only rooms onto ITS own token row
-- (anonymous-friendly, same grant pattern as register_push_token: a row
-- can only be touched by presenting the same user_id + token that was
-- registered). p_codes is an array of space codes; empty = nothing held
-- back. p_name is the sender's display name for "@Name" matching.
CREATE OR REPLACE FUNCTION public.set_push_mention_only(
  p_user_id text,
  p_token text,
  p_codes jsonb,
  p_name text DEFAULT NULL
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
  -- A mention-only list is a handful of space codes; anything huge is garbage.
  IF p_codes IS NOT NULL AND pg_column_size(p_codes) > 8192 THEN
    RAISE EXCEPTION 'Mention-only list too large';
  END IF;
  UPDATE public.push_tokens
  SET mention_only = coalesce(p_codes, '[]'::jsonb),
      display_name = left(coalesce(p_name, ''), 40),
      updated_at = now()
  WHERE user_id = left(btrim(p_user_id), 64)
    AND token = left(btrim(p_token), 1024);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_push_mention_only(text, text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_push_mention_only(text, text, jsonb, text)
  TO anon, authenticated;
