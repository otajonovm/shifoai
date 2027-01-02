-- Google and Telegram web sign-in for existing clinic users.
-- Unknown identities never create users. token_hash only; never store raw login tokens.

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "google_sub" TEXT,
  ADD COLUMN IF NOT EXISTS "google_email" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "users_google_sub_key" ON "users"("google_sub");
CREATE INDEX IF NOT EXISTS "users_google_email_idx" ON "users"("google_email");

CREATE TABLE IF NOT EXISTS "telegram_web_login_tokens" (
  "id" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "telegram_user_id" BIGINT,
  "user_id" TEXT,
  "clinic_id" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "consumed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "telegram_web_login_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "telegram_web_login_tokens_token_hash_key"
  ON "telegram_web_login_tokens"("token_hash");
CREATE INDEX IF NOT EXISTS "telegram_web_login_tokens_expires_at_idx"
  ON "telegram_web_login_tokens"("expires_at");

ALTER TABLE telegram_web_login_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_web_login_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS telegram_web_login_tokens_deny_app ON telegram_web_login_tokens;
CREATE POLICY telegram_web_login_tokens_deny_app ON telegram_web_login_tokens
  USING (false)
  WITH CHECK (false);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE telegram_web_login_tokens TO shifo_app;

CREATE OR REPLACE FUNCTION auth_lookup_user_by_google_sub(p_google_sub text)
RETURNS TABLE (
  id text,
  clinic_id text,
  clinic_slug text,
  role clinic_role,
  is_active boolean,
  full_name text,
  email text,
  phone_e164 text,
  google_sub text,
  google_email text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id,
    u.clinic_id,
    c.slug,
    u.role,
    u.is_active,
    u.full_name,
    u.email,
    u.phone_e164,
    u.google_sub,
    u.google_email
  FROM users u
  JOIN clinics c ON c.id = u.clinic_id
  WHERE u.google_sub = p_google_sub
    AND p_google_sub IS NOT NULL
    AND btrim(p_google_sub) <> '';
$$;

CREATE OR REPLACE FUNCTION auth_lookup_users_by_email(p_email text)
RETURNS TABLE (
  id text,
  clinic_id text,
  clinic_slug text,
  role clinic_role,
  is_active boolean,
  full_name text,
  email text,
  phone_e164 text,
  google_sub text,
  google_email text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id,
    u.clinic_id,
    c.slug,
    u.role,
    u.is_active,
    u.full_name,
    u.email,
    u.phone_e164,
    u.google_sub,
    u.google_email
  FROM users u
  JOIN clinics c ON c.id = u.clinic_id
  WHERE lower(u.email) = lower(p_email)
    AND p_email IS NOT NULL
    AND btrim(p_email) <> '';
$$;

CREATE OR REPLACE FUNCTION create_telegram_web_login(p_token_hash text, p_expires_at timestamptz)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id text;
BEGIN
  v_id := 'twl_' || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO telegram_web_login_tokens (id, token_hash, status, expires_at)
  VALUES (v_id, p_token_hash, 'pending', p_expires_at);
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION get_telegram_web_login(p_token_hash text)
RETURNS TABLE (
  id text,
  status text,
  telegram_user_id bigint,
  user_id text,
  clinic_id text,
  expires_at timestamptz,
  consumed_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.status,
    t.telegram_user_id,
    t.user_id,
    t.clinic_id,
    t.expires_at,
    t.consumed_at
  FROM telegram_web_login_tokens t
  WHERE t.token_hash = p_token_hash;
$$;

CREATE OR REPLACE FUNCTION confirm_telegram_web_login(p_token_hash text, p_tg_user_id bigint)
RETURNS TABLE (
  status text,
  user_id text,
  clinic_id text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token telegram_web_login_tokens%ROWTYPE;
  v_user users%ROWTYPE;
BEGIN
  SELECT * INTO v_token
  FROM telegram_web_login_tokens
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    status := 'missing';
    user_id := NULL;
    clinic_id := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_token.consumed_at IS NOT NULL OR v_token.expires_at <= now() THEN
    status := 'expired';
    user_id := NULL;
    clinic_id := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_token.status <> 'pending' THEN
    status := v_token.status;
    user_id := v_token.user_id;
    clinic_id := v_token.clinic_id;
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_user
  FROM users
  WHERE telegram_user_id = p_tg_user_id
    AND is_active = true
  LIMIT 1;

  IF NOT FOUND THEN
    UPDATE telegram_web_login_tokens
    SET status = 'rejected', telegram_user_id = p_tg_user_id
    WHERE id = v_token.id;
    status := 'rejected';
    user_id := NULL;
    clinic_id := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE telegram_web_login_tokens
  SET
    status = 'confirmed',
    telegram_user_id = p_tg_user_id,
    user_id = v_user.id,
    clinic_id = v_user.clinic_id
  WHERE id = v_token.id;

  status := 'confirmed';
  user_id := v_user.id;
  clinic_id := v_user.clinic_id;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION consume_telegram_web_login(p_token_hash text)
RETURNS TABLE (
  status text,
  user_id text,
  clinic_id text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token telegram_web_login_tokens%ROWTYPE;
BEGIN
  SELECT * INTO v_token
  FROM telegram_web_login_tokens
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    status := 'missing';
    user_id := NULL;
    clinic_id := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_token.consumed_at IS NOT NULL OR v_token.expires_at <= now() THEN
    status := 'expired';
    user_id := NULL;
    clinic_id := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_token.status = 'rejected' THEN
    UPDATE telegram_web_login_tokens
    SET consumed_at = now()
    WHERE id = v_token.id AND consumed_at IS NULL;
    status := 'rejected';
    user_id := NULL;
    clinic_id := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  IF v_token.status <> 'confirmed' OR v_token.user_id IS NULL OR v_token.clinic_id IS NULL THEN
    status := 'pending';
    user_id := NULL;
    clinic_id := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE telegram_web_login_tokens
  SET status = 'consumed', consumed_at = now()
  WHERE id = v_token.id AND consumed_at IS NULL AND status = 'confirmed';

  IF NOT FOUND THEN
    status := 'expired';
    user_id := NULL;
    clinic_id := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  status := 'consumed';
  user_id := v_token.user_id;
  clinic_id := v_token.clinic_id;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION auth_lookup_user_by_google_sub(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_lookup_users_by_email(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION create_telegram_web_login(text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION get_telegram_web_login(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION confirm_telegram_web_login(text, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION consume_telegram_web_login(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION auth_lookup_user_by_google_sub(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION auth_lookup_users_by_email(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION create_telegram_web_login(text, timestamptz) TO shifo_app;
GRANT EXECUTE ON FUNCTION get_telegram_web_login(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION confirm_telegram_web_login(text, bigint) TO shifo_app;
GRANT EXECUTE ON FUNCTION consume_telegram_web_login(text) TO shifo_app;
