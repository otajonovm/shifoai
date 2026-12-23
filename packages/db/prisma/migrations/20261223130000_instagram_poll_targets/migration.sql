-- Polling fallback lists connected Instagram accounts without a tenant JWT.
-- The function returns clinic/account metadata only (no tokens or message text).
-- SECURITY DEFINER runs as the migration owner. The app role then reads the
-- encrypted token and writes inbound messages inside withClinic().

CREATE OR REPLACE FUNCTION instagram_list_poll_targets()
RETURNS TABLE (
  clinic_id text,
  ig_account_id text,
  last_webhook_at timestamp(3),
  created_at timestamp(3),
  updated_at timestamp(3)
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.clinic_id,
    c.ig_account_id,
    c.last_webhook_at,
    c.created_at,
    c.updated_at
  FROM instagram_connections c
  WHERE c.status = 'connected'
    AND c.is_enabled = true
    AND c.access_token_enc IS NOT NULL
    AND c.ig_account_id <> '';
$$;

REVOKE ALL ON FUNCTION instagram_list_poll_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION instagram_list_poll_targets() TO shifo_app;
