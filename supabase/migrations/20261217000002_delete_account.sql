-- Gap #12: Delete account — one action destroys an identity EVERYWHERE.
--
-- Before this, "Erase identity from this device" only wiped the browser:
-- identity_keys, push_tokens, memberships, owned rooms and messages all
-- survived on the server, and the old permanent key could restore them.
--
-- delete_my_account(p_user_id, p_reg_hash) proves ownership with the
-- registration hash (SHA-256 of the permanent key) that register_identity
-- already stores — knowing a MAMA-… identity code does NOT give it.
--
-- A tombstone in deleted_identities then keeps the identity dead: the same
-- key can never re-register (register_identity raises) and a restore attempt
-- fails with a clear message (get_member_space_codes raises).
--
-- All statements run inside one function body = one transaction: a failure
-- halfway rolls everything back, so a half-deleted account cannot exist.

CREATE TABLE IF NOT EXISTS public.deleted_identities (
  user_id text PRIMARY KEY,
  deleted_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.deleted_identities FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.deleted_identities TO service_role;

CREATE OR REPLACE FUNCTION public.delete_my_account(
  p_user_id text,
  p_reg_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := left(btrim(coalesce(p_user_id, '')), 64);
  v_hash text := left(btrim(coalesce(p_reg_hash, '')), 128);
  v_owned boolean := false;
BEGIN
  IF v_uid = '' OR v_hash = '' THEN
    RAISE EXCEPTION 'Missing identity fields';
  END IF;

  -- Ownership proof: only the holder of the permanent key knows this hash.
  SELECT (k.reg_hash = v_hash) INTO v_owned
    FROM public.identity_keys k
   WHERE k.user_id = v_uid;
  IF NOT COALESCE(v_owned, false) THEN
    RAISE EXCEPTION 'Wrong key for this account';
  END IF;

  -- Rooms I own vanish for everyone. FK cascade (spaces → messages,
  -- space_members, space_bans, space_join_requests, admin_tickets,
  -- direct_threads, and message_reactions via the message FK) does the
  -- room-scoped work — the same cascade delete_space_for_everyone relies on.
  DELETE FROM public.spaces WHERE owner_id = v_uid;

  -- Everything else that references this identity.
  DELETE FROM public.space_members       WHERE user_id = v_uid;
  DELETE FROM public.space_bans          WHERE banned_user_id = v_uid OR banned_by = v_uid;
  DELETE FROM public.space_join_requests WHERE user_id = v_uid;
  DELETE FROM public.admin_tickets       WHERE user_id = v_uid;
  DELETE FROM public.dm_requests         WHERE requester = v_uid OR target = v_uid;
  DELETE FROM public.dm_approvals        WHERE approved_by = v_uid OR approved_for = v_uid;
  DELETE FROM public.direct_threads      WHERE user_a = v_uid OR user_b = v_uid OR created_by = v_uid;
  DELETE FROM public.message_reactions   WHERE user_id = v_uid;
  DELETE FROM public.user_profiles       WHERE user_id = v_uid;
  DELETE FROM public.linked_devices      WHERE user_id = v_uid;
  DELETE FROM public.meet_queue          WHERE identity = v_uid;
  DELETE FROM public.meet_recent         WHERE identity = v_uid OR other = v_uid;
  DELETE FROM public.push_tokens         WHERE user_id = v_uid;
  DELETE FROM public.identity_keys       WHERE user_id = v_uid;

  -- My read receipts / view-once opens on OTHER people's messages.
  UPDATE public.messages
     SET read_by = COALESCE(
           (SELECT jsonb_object_agg(e.key, e.value)
              FROM jsonb_each_text(COALESCE(read_by, '{}'::jsonb)) AS e
             WHERE e.key <> v_uid),
           '{}'::jsonb)
   WHERE read_by IS NOT NULL AND read_by ? v_uid;

  UPDATE public.messages
     SET viewed_by = array_remove(viewed_by, v_uid)
   WHERE viewed_by IS NOT NULL AND viewed_by @> ARRAY[v_uid];

  -- My messages in other people's rooms (owned rooms already cascaded).
  -- Replies/pins that pointed at them survive: pinned_message_id is
  -- ON DELETE SET NULL and reply_to has no FK.
  DELETE FROM public.messages WHERE author_id = v_uid;

  -- Tombstone: the same permanent key can never bring this identity back.
  INSERT INTO public.deleted_identities (user_id) VALUES (v_uid)
    ON CONFLICT (user_id) DO NOTHING;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_my_account(text, text) TO anon, authenticated;

-- Tombstone gate #1: re-registering a deleted identity must fail.
-- (Same signature/return type as before — CREATE OR REPLACE keeps grants.)
CREATE OR REPLACE FUNCTION public.register_identity(
  p_user_id text,
  p_public_jwk text,
  p_reg_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := left(btrim(coalesce(p_user_id, '')), 64);
  v_jwk text := btrim(coalesce(p_public_jwk, ''));
  v_hash text := btrim(coalesce(p_reg_hash, ''));
  v_row public.identity_keys%ROWTYPE;
BEGIN
  IF v_uid = '' OR v_jwk = '' OR v_hash = '' THEN
    RAISE EXCEPTION 'Missing identity fields';
  END IF;
  IF char_length(v_jwk) > 512 THEN
    RAISE EXCEPTION 'Invalid identity key';
  END IF;
  IF v_jwk NOT LIKE '%"kty":"EC"%' OR v_jwk NOT LIKE '%"crv":"P-256"%' THEN
    RAISE EXCEPTION 'Invalid identity key';
  END IF;
  IF EXISTS (SELECT 1 FROM public.deleted_identities d WHERE d.user_id = v_uid) THEN
    RAISE EXCEPTION 'This account was deleted';
  END IF;
  SELECT * INTO v_row FROM public.identity_keys k WHERE k.user_id = v_uid;
  IF NOT FOUND THEN
    INSERT INTO public.identity_keys (user_id, public_jwk, reg_hash)
    VALUES (v_uid, v_jwk, left(v_hash, 128));
    RETURN true;
  END IF;
  IF v_row.public_jwk = v_jwk THEN
    UPDATE public.identity_keys SET updated_at = now() WHERE user_id = v_uid;
    RETURN true;
  END IF;
  RAISE EXCEPTION 'IDENTITY_KEY_CONFLICT';
END;
$$;

-- Tombstone gate #2: a restore with the old key of a deleted account must
-- fail loudly instead of silently loading an empty shell. Same signature
-- and return type as the existing SQL body — only the language changes,
-- which CREATE OR REPLACE allows (grants are kept).
CREATE OR REPLACE FUNCTION public.get_member_space_codes(p_user_id text)
RETURNS TABLE (code text, owner_id text, is_direct boolean)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.deleted_identities d WHERE d.user_id = btrim(p_user_id)
  ) THEN
    RAISE EXCEPTION 'This account was deleted';
  END IF;
  RETURN QUERY
    SELECT s.code AS code,
           s.owner_id AS owner_id,
           EXISTS (
             SELECT 1 FROM public.direct_threads d2 WHERE d2.space_id = s.id
           ) AS is_direct
    FROM public.space_members m
    JOIN public.spaces s ON s.id = m.space_id
    WHERE m.user_id = btrim(p_user_id);
END;
$$;
