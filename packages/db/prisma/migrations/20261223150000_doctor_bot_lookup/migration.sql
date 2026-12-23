-- Doctor Bot webhook and Mini App auth arrive without a tenant JWT.
-- These helpers resolve clinic/user ids only (no patient data) so the app role
-- can then read or write inside withClinic(). SECURITY DEFINER runs as the
-- migration owner. The app role never scans tenant tables outside withClinic().

CREATE OR REPLACE FUNCTION doctor_bot_lookup_link_token(p_token_hash text)
RETURNS TABLE (
  clinic_id text,
  user_id text,
  expires_at timestamptz,
  used_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.clinic_id,
    t.user_id,
    t.expires_at,
    t.used_at
  FROM telegram_link_tokens t
  WHERE t.token_hash = p_token_hash
    AND p_token_hash <> ''
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION doctor_bot_lookup_telegram_user(p_telegram_user_id text)
RETURNS TABLE (
  user_id text,
  clinic_id text,
  is_active boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id AS user_id,
    u.clinic_id,
    u.is_active
  FROM users u
  WHERE u.telegram_user_id = p_telegram_user_id
    AND p_telegram_user_id <> ''
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION doctor_bot_lookup_chat(p_chat_id text)
RETURNS TABLE (clinic_id text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id AS clinic_id
  FROM clinics c
  WHERE c.doctor_telegram_chat_id = p_chat_id
    AND p_chat_id <> ''
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION doctor_bot_lookup_link_token(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION doctor_bot_lookup_telegram_user(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION doctor_bot_lookup_chat(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION doctor_bot_lookup_link_token(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION doctor_bot_lookup_telegram_user(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION doctor_bot_lookup_chat(text) TO shifo_app;
