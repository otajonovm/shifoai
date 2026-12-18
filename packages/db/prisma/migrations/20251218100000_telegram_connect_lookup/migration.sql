-- Webhook updates arrive without a tenant JWT. These helpers resolve a clinic id
-- only (no patient data) so the app role can then write inside withClinic().
-- SECURITY DEFINER runs as the migration owner. The app role then writes inside withClinic().

CREATE OR REPLACE FUNCTION telegram_lookup_connect_token(p_token_hash text)
RETURNS TABLE (clinic_id text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.clinic_id
  FROM channel_connections c
  WHERE c.channel = 'telegram_business'
    AND c.metadata->>'connectTokenHash' = p_token_hash
    AND COALESCE(c.metadata->>'connectExpiresAt', '') ~ '^[0-9]{4}-'
    AND (c.metadata->>'connectExpiresAt')::timestamptz > now()
  ORDER BY c.updated_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION telegram_lookup_telegram_user(p_user_id text)
RETURNS TABLE (clinic_id text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.clinic_id
  FROM channel_connections c
  WHERE c.channel = 'telegram_business'
    AND c.metadata->>'telegramUserId' = p_user_id
    AND p_user_id <> ''
  ORDER BY c.updated_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION telegram_lookup_business_connection(p_business_connection_id text)
RETURNS TABLE (clinic_id text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.clinic_id
  FROM channel_connections c
  WHERE c.channel = 'telegram_business'
    AND c.business_connection_id = p_business_connection_id
    AND p_business_connection_id <> ''
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION telegram_lookup_clinic_slug(p_slug text)
RETURNS TABLE (clinic_id text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id AS clinic_id
  FROM clinics c
  WHERE c.slug = lower(btrim(p_slug))
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION telegram_lookup_connect_token(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION telegram_lookup_telegram_user(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION telegram_lookup_business_connection(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION telegram_lookup_clinic_slug(text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION telegram_lookup_connect_token(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION telegram_lookup_telegram_user(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION telegram_lookup_business_connection(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION telegram_lookup_clinic_slug(text) TO shifo_app;
