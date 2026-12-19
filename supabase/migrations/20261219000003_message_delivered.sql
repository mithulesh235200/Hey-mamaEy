-- Gap M: delivered tick (✓✓) between "sent" (✓) and "read" (blue ✓✓).
--
-- `read_by` already answers WHO read a message; this adds WHO received it.
-- The receiving client stamps `delivered_by` for every incoming message the
-- moment it lands on the device — even when the chat is closed — so the
-- sender's single tick flips to a double one without the reader ever
-- opening the conversation.
--
-- A plain id array (like `viewed_by`): the tick only needs "anyone got it",
-- no per-reader timestamp, so no jsonb map and no extra read RPC.

ALTER TABLE public.messages
ADD COLUMN IF NOT EXISTS delivered_by text[];

-- Batch stamp: one call per room covers every unstamped row it holds.
-- Same gates as mark_space_messages_read — never my own messages, never a
-- row this device already acknowledged, only the retained 7-day window.
CREATE OR REPLACE FUNCTION public.mark_space_messages_delivered(
  p_code text,
  p_deliverer_id text,
  p_password_hash text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_space uuid;
  v_uid text := left(btrim(coalesce(p_deliverer_id, '')), 64);
  v_updated integer;
BEGIN
  IF v_uid = '' THEN
    RETURN 0;
  END IF;
  SELECT s.id INTO v_space
  FROM public.get_space_by_code(p_code, p_password_hash) s;
  IF v_space IS NULL THEN
    RETURN 0;
  END IF;

  UPDATE public.messages AS m
  SET delivered_by = coalesce(m.delivered_by, ARRAY[]::text[]) || ARRAY[v_uid]
  WHERE m.space_id = v_space
    AND m.author_id <> v_uid
    AND NOT (coalesce(m.delivered_by, ARRAY[]::text[]) @> ARRAY[v_uid])
    AND m.created_at >= NOW() - INTERVAL '7 days';

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_space_messages_delivered(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_space_messages_delivered(text, text, text) TO anon, authenticated;
