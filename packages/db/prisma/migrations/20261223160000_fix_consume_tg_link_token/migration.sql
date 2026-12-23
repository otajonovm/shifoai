-- Recreate consume_tg_link_token with aliased tables and qualified columns.
-- RETURNS TABLE (clinic_id, user_id, clinic_name) makes those names OUT
-- parameters, so an unqualified users.clinic_id reference is ambiguous.

CREATE OR REPLACE FUNCTION consume_tg_link_token(
  p_token_hash text,
  p_tg_user_id bigint,
  p_tg_chat_id bigint
)
RETURNS TABLE (
  clinic_id text,
  user_id text,
  clinic_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token telegram_link_tokens%ROWTYPE;
  v_existing_user_id text;
  v_clinic_name text;
BEGIN
  IF p_token_hash IS NULL OR btrim(p_token_hash) = '' OR p_tg_user_id IS NULL OR p_tg_chat_id IS NULL THEN
    RETURN;
  END IF;

  SELECT
    t.id,
    t.user_id,
    t.clinic_id,
    t.token_hash,
    t.expires_at,
    t.used_at,
    t.created_at
    INTO v_token
  FROM telegram_link_tokens AS t
  WHERE t.token_hash = p_token_hash
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_token.used_at IS NOT NULL OR v_token.expires_at <= now() THEN
    RETURN;
  END IF;

  SELECT u.id
    INTO v_existing_user_id
  FROM users AS u
  WHERE u.telegram_user_id = p_tg_user_id
  LIMIT 1;

  IF v_existing_user_id IS NOT NULL AND v_existing_user_id <> v_token.user_id THEN
    RAISE EXCEPTION 'telegram_user_already_linked'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE users AS u
  SET
    telegram_user_id = p_tg_user_id,
    telegram_chat_id = p_tg_chat_id,
    updated_at = now()
  WHERE u.id = v_token.user_id
    AND u.clinic_id = v_token.clinic_id
    AND u.is_active = true;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE clinics AS c
  SET
    doctor_telegram_chat_id = p_tg_chat_id::text,
    updated_at = now()
  WHERE c.id = v_token.clinic_id;

  UPDATE telegram_link_tokens AS t
  SET used_at = now()
  WHERE t.id = v_token.id
    AND t.used_at IS NULL;

  SELECT c.name
    INTO v_clinic_name
  FROM clinics AS c
  WHERE c.id = v_token.clinic_id;

  clinic_id := v_token.clinic_id;
  user_id := v_token.user_id;
  clinic_name := COALESCE(v_clinic_name, '');
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION consume_tg_link_token(text, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION consume_tg_link_token(text, bigint, bigint) TO shifo_app;
