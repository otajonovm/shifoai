-- Prisma DateTime maps to timestamp(3) without time zone. Cast to timestamptz
-- so RETURNS TABLE signatures match at runtime.

CREATE OR REPLACE FUNCTION admin_consume_challenge(p_token_hash text)
RETURNS TABLE (
  id text,
  admin_id text,
  purpose text,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  DELETE FROM admin_login_challenges c
  WHERE c.token_hash = p_token_hash
  RETURNING c.id, c.admin_id, c.purpose, c.expires_at::timestamptz;
END;
$$;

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
  SELECT c.id, c.admin_id, c.purpose, c.expires_at::timestamptz
  FROM admin_login_challenges c
  WHERE c.token_hash = p_token_hash
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION admin_lookup_refresh(p_token_hash text)
RETURNS TABLE (
  id text,
  admin_id text,
  family_id text,
  replaced_by_id text,
  revoked_at timestamptz,
  expires_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    t.id,
    t.admin_id,
    t.family_id,
    t.replaced_by_id,
    t.revoked_at::timestamptz,
    t.expires_at::timestamptz
  FROM admin_refresh_tokens t
  WHERE t.token_hash = p_token_hash
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION admin_list_system_events(p_since timestamptz, p_limit int)
RETURNS TABLE (
  id text,
  clinic_id text,
  clinic_name text,
  source text,
  status text,
  error_code text,
  summary text,
  retryable boolean,
  queue_name text,
  job_id text,
  created_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    e.id,
    e.clinic_id,
    c.name,
    e.source,
    e.status,
    e.error_code,
    e.summary,
    e.retryable,
    e.queue_name,
    e.job_id,
    e.created_at::timestamptz
  FROM system_events e
  LEFT JOIN clinics c ON c.id = e.clinic_id
  WHERE e.created_at >= p_since
  ORDER BY e.created_at DESC
  LIMIT GREATEST(1, LEAST(p_limit, 100));
$$;

CREATE OR REPLACE FUNCTION admin_list_support_audit(p_limit int)
RETURNS TABLE (
  id text,
  created_at timestamptz,
  actor_id text,
  actor_name text,
  clinic_id text,
  clinic_name text,
  action text,
  reason text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    a.id,
    a.created_at::timestamptz,
    a.actor_id,
    COALESCE(p.full_name, a.actor_id),
    a.clinic_id,
    c.name,
    a.action,
    COALESCE(a.metadata->>'reason', '')
  FROM audit_logs a
  LEFT JOIN platform_admins p ON p.id = a.actor_id
  LEFT JOIN clinics c ON c.id = a.clinic_id
  WHERE a.actor_type::text IN ('support', 'super_admin')
  ORDER BY a.created_at DESC
  LIMIT GREATEST(1, LEAST(p_limit, 100));
$$;

REVOKE ALL ON FUNCTION admin_consume_challenge(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_lookup_challenge(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_lookup_refresh(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_list_system_events(timestamptz, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_list_support_audit(int) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION admin_consume_challenge(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_lookup_challenge(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_lookup_refresh(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_list_system_events(timestamptz, int) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_list_support_audit(int) TO shifo_app;
