-- Doctor bot Mini App linking: BigInt Telegram ids, 10-minute link tokens,
-- and SECURITY DEFINER helpers so /start and initData never weaken RLS.

ALTER TABLE "users"
  ALTER COLUMN "telegram_user_id" TYPE BIGINT
  USING (
    CASE
      WHEN "telegram_user_id" IS NULL OR btrim("telegram_user_id") = '' THEN NULL
      WHEN "telegram_user_id" ~ '^[0-9]+$' THEN "telegram_user_id"::bigint
      ELSE NULL
    END
  );

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "telegram_chat_id" BIGINT;

CREATE INDEX IF NOT EXISTS "users_telegram_chat_id_idx" ON "users"("telegram_chat_id");
CREATE INDEX IF NOT EXISTS "telegram_link_tokens_expires_at_idx" ON "telegram_link_tokens"("expires_at");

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

  SELECT *
    INTO v_token
  FROM telegram_link_tokens
  WHERE token_hash = p_token_hash
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_token.used_at IS NOT NULL OR v_token.expires_at <= now() THEN
    RETURN;
  END IF;

  SELECT u.id
    INTO v_existing_user_id
  FROM users u
  WHERE u.telegram_user_id = p_tg_user_id
  LIMIT 1;

  IF v_existing_user_id IS NOT NULL AND v_existing_user_id <> v_token.user_id THEN
    RAISE EXCEPTION 'telegram_user_already_linked'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE users
  SET
    telegram_user_id = p_tg_user_id,
    telegram_chat_id = p_tg_chat_id,
    updated_at = now()
  WHERE id = v_token.user_id
    AND clinic_id = v_token.clinic_id
    AND is_active = true;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE clinics
  SET
    doctor_telegram_chat_id = p_tg_chat_id::text,
    updated_at = now()
  WHERE id = v_token.clinic_id;

  UPDATE telegram_link_tokens
  SET used_at = now()
  WHERE id = v_token.id
    AND used_at IS NULL;

  SELECT c.name
    INTO v_clinic_name
  FROM clinics c
  WHERE c.id = v_token.clinic_id;

  clinic_id := v_token.clinic_id;
  user_id := v_token.user_id;
  clinic_name := COALESCE(v_clinic_name, '');
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION resolve_doctor_by_tg_id(p_tg_user_id bigint)
RETURNS TABLE (
  user_id text,
  clinic_id text,
  role clinic_role,
  telegram_chat_id bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id AS user_id,
    u.clinic_id,
    u.role,
    u.telegram_chat_id
  FROM users u
  WHERE u.telegram_user_id = p_tg_user_id
    AND u.is_active = true
    AND p_tg_user_id IS NOT NULL
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION consume_tg_link_token(text, bigint, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION resolve_doctor_by_tg_id(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION consume_tg_link_token(text, bigint, bigint) TO shifo_app;
GRANT EXECUTE ON FUNCTION resolve_doctor_by_tg_id(bigint) TO shifo_app;
