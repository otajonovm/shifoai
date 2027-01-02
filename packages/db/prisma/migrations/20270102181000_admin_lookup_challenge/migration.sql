CREATE OR REPLACE FUNCTION admin_lookup_challenge(p_token_hash text)
RETURNS TABLE (
  id text,
  admin_id text,
  purpose text,
  expires_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.admin_id, c.purpose, c.expires_at
  FROM admin_login_challenges c
  WHERE c.token_hash = p_token_hash
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION admin_lookup_challenge(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_lookup_challenge(text) TO shifo_app;
