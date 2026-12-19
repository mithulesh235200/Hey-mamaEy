-- Gap E: archived chats stay silent (WhatsApp behaviour). Each device
-- mirrors the rooms it has ARCHIVED onto its own push_tokens row; the push
-- edge function then drops those tokens for messages in an archived room —
-- exactly like mute (muted_until), quiet hours (quiet_hours), the
-- blocklist (blocked_authors) and mention-only (mention_only) already do.
-- In-app chime / desktop notification / foreground toast gate the same way
-- client-side; this closes the background-push hole.
--
-- get_space_push_tokens gains an `archived_codes` output column. DROP +
-- CREATE (not CREATE OR REPLACE): return-shape changes break PostgREST's
-- cached signature (PGRST203). Service-role only — no client types.

ALTER TABLE public.push_tokens
  ADD COLUMN IF NOT EXISTS archived_codes jsonb;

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
  display_name text,
  archived_codes jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT t.user_id, t.token, t.platform, t.muted_until, t.quiet_hours,
         t.blocked_authors, t.mention_only, t.display_name, t.archived_codes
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

-- The client mirrors ITS archived rooms onto ITS own token row (same
-- anonymous-friendly grant pattern as set_push_mention_only: a row can
-- only be touched by presenting the same user_id + token that was
-- registered). p_codes is an array of space codes; empty = nothing
-- silenced.
CREATE OR REPLACE FUNCTION public.set_push_archived(
  p_user_id text,
  p_token text,
  p_codes jsonb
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
  -- An archive list is a handful of space codes; anything huge is garbage.
  IF p_codes IS NOT NULL AND pg_column_size(p_codes) > 8192 THEN
    RAISE EXCEPTION 'Archive list too large';
  END IF;
  UPDATE public.push_tokens
  SET archived_codes = coalesce(p_codes, '[]'::jsonb),
      updated_at = now()
  WHERE user_id = left(btrim(p_user_id), 64)
    AND token = left(btrim(p_token), 1024);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.set_push_archived(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_push_archived(text, text, jsonb)
  TO anon, authenticated;
