-- Gap F: in-chat search over FULL history. The header search box inside a
-- room used to filter only messages already loaded on screen; this adds an
-- optional scope so the same RPC can search one space's entire history.
--
-- Same privacy rules as 20261124000000 (membership filter, ciphertext
-- skipped, strpos matching). p_space_id DEFAULT NULL keeps the global
-- home-screen search behaviour unchanged; when set, hits are confined to
-- that room (membership check still applies on top).
--
-- DROP + CREATE (not CREATE OR REPLACE): the signature changed, and the
-- old (text, text, integer) must go or 3-arg calls become ambiguous.

DROP FUNCTION IF EXISTS public.search_messages(text, text, integer);

CREATE FUNCTION public.search_messages(
  p_query text,
  p_user_id text,
  p_limit integer DEFAULT 50,
  p_space_id uuid DEFAULT NULL
)
RETURNS SETOF public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q text := lower(coalesce(p_query, ''));
BEGIN
  IF length(trim(v_q)) < 2 OR p_user_id IS NULL THEN
    RETURN;
  END IF;
  RETURN QUERY
    SELECT m.*
    FROM public.messages m
    JOIN public.spaces s ON s.id = m.space_id
    WHERE m.text IS NOT NULL
      AND left(m.text, 9) <> '__enc1__.'
      AND strpos(lower(m.text), trim(v_q)) > 0
      AND (p_space_id IS NULL OR m.space_id = p_space_id)
      AND (
        EXISTS (
          SELECT 1 FROM public.space_members sm
          WHERE sm.space_id = m.space_id AND sm.user_id = p_user_id
        )
        OR s.owner_id = p_user_id
        OR m.author_id = p_user_id
      )
    ORDER BY m.created_at DESC
    LIMIT LEAST(GREATEST(coalesce(p_limit, 50), 1), 100);
END;
$$;

REVOKE ALL ON FUNCTION public.search_messages(text, text, integer, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_messages(text, text, integer, uuid)
  TO anon, authenticated;
