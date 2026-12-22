-- Edit feedback: `edit_space_message` rewrote the text but left no trace,
-- so Message.editedAt could never be populated — the "(edited)" mark never
-- showed, and a reload forgot the message was ever edited. Stamp
-- edited_at on every edit (nullable: old messages simply stay unmarked).

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS edited_at timestamptz;

CREATE OR REPLACE FUNCTION public.edit_space_message(
  p_code text,
  p_message_id uuid,
  p_author_id text,
  p_text text,
  p_password_hash text DEFAULT NULL,
  p_sig text DEFAULT NULL
)
RETURNS public.messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_message public.messages;
  v_sig text := nullif(btrim(coalesce(p_sig, '')), '');
BEGIN
  IF btrim(coalesce(p_text, '')) = '' THEN
    RAISE EXCEPTION 'Message text cannot be empty';
  END IF;
  IF length(p_text) > 20000 THEN
    RAISE EXCEPTION 'Message text is too long';
  END IF;
  IF v_sig IS NOT NULL AND char_length(v_sig) > 256 THEN
    RAISE EXCEPTION 'Invalid signature';
  END IF;
  SELECT s.id INTO v_id FROM public.get_space_by_code(p_code, p_password_hash, p_author_id, false) s;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Space not found';
  END IF;

  UPDATE public.messages m
  SET text = p_text, sig = v_sig, edited_at = now()
  WHERE m.id = p_message_id
    AND m.space_id = v_id
    AND m.author_id = left(coalesce(nullif(btrim(p_author_id), ''), 'ANON'), 64)
    AND m.kind = 'text'
  RETURNING m.* INTO v_message;

  IF v_message.id IS NULL THEN
    RAISE EXCEPTION 'Message not found or not owned by this identity';
  END IF;
  RETURN v_message;
END;
$$;
