-- Message Info (WhatsApp-style "Read by"): per-member read receipts.
--
-- `read_at` stays the "anyone has read" flag behind the double-tick.
-- `read_by` is a reader-id → timestamp map stamped by
-- mark_space_messages_read — one entry per member, only for messages
-- authored by someone else, only for messages from the last 7 days.

ALTER TABLE public.messages
ADD COLUMN IF NOT EXISTS read_by jsonb;

CREATE OR REPLACE FUNCTION public.mark_space_messages_read(
  p_code text,
  p_reader_id text,
  p_password_hash text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_updated integer;
  v_reader_id text := left(btrim(coalesce(p_reader_id, '')), 64);
BEGIN
  IF v_reader_id = '' THEN
    RETURN 0;
  END IF;
  SELECT s.id INTO v_id FROM public.get_space_by_code(p_code, p_password_hash) s;
  IF v_id IS NULL THEN
    RETURN 0;
  END IF;

  -- One receipt per reader: the read_by gate replaces the old
  -- `read_at IS NULL` gate, which only ever recorded the FIRST reader and
  -- could not tell WHO read a message. Receipts self-heal for messages
  -- read before this migration — their next open stamps them.
  UPDATE public.messages AS m
  SET read_at = NOW(),
      read_by = coalesce(m.read_by, '{}'::jsonb)
        || jsonb_build_object(v_reader_id, to_jsonb(NOW()))
  WHERE m.space_id = v_id
    AND m.author_id <> v_reader_id
    AND (m.read_by IS NULL OR NOT (m.read_by ? v_reader_id))
    AND m.created_at >= NOW() - INTERVAL '7 days';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_space_messages_read(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_space_messages_read(text, text, text) TO anon, authenticated;

-- Read receipts for ONE message. The Message Info dialog polls this while
-- open: the message list poll only streams rows NEWER than the last fetch,
-- so an old message's receipts would never refresh through it.
CREATE OR REPLACE FUNCTION public.get_message_read_by(
  p_code text,
  p_message_id uuid,
  p_password_hash text DEFAULT NULL
)
RETURNS TABLE (reader_id text, read_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT entries.key AS reader_id,
         entries.value::timestamptz AS read_at
  FROM public.messages AS m,
    LATERAL jsonb_each_text(coalesce(m.read_by, '{}'::jsonb)) AS entries(key, value)
  WHERE m.id = p_message_id
    AND m.space_id = (SELECT s.id FROM public.get_space_by_code(p_code, p_password_hash) s);
$$;

REVOKE ALL ON FUNCTION public.get_message_read_by(text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_message_read_by(text, uuid, text) TO anon, authenticated;
