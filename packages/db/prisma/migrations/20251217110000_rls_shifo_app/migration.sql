-- Tenant RLS + app role + SECURITY DEFINER auth helpers.
-- clinic_id columns are TEXT (cuid), not UUID.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shifo_app') THEN
    CREATE ROLE shifo_app LOGIN PASSWORD 'shifo_app' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END
$$;

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO shifo_app', current_database());
END
$$;
GRANT USAGE ON SCHEMA public TO shifo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO shifo_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO shifo_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO shifo_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO shifo_app;

-- Clinics: tenant key is the primary key.
ALTER TABLE clinics ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinics FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS clinics_tenant_isolation ON clinics;
CREATE POLICY clinics_tenant_isolation ON clinics
  USING (id = current_setting('app.current_clinic_id', true))
  WITH CHECK (id = current_setting('app.current_clinic_id', true));

-- Helper for clinic_id tables.
CREATE OR REPLACE FUNCTION shifo_apply_tenant_rls(table_name text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
  EXECUTE format('DROP POLICY IF EXISTS %I ON %I', table_name || '_tenant_isolation', table_name);
  EXECUTE format(
    'CREATE POLICY %I ON %I USING (clinic_id = current_setting(''app.current_clinic_id'', true)) WITH CHECK (clinic_id = current_setting(''app.current_clinic_id'', true))',
    table_name || '_tenant_isolation',
    table_name
  );
END;
$$;

SELECT shifo_apply_tenant_rls('users');
SELECT shifo_apply_tenant_rls('services');
SELECT shifo_apply_tenant_rls('working_hours');
SELECT shifo_apply_tenant_rls('refresh_tokens');
SELECT shifo_apply_tenant_rls('patients');
SELECT shifo_apply_tenant_rls('branches');
SELECT shifo_apply_tenant_rls('telegram_link_tokens');
SELECT shifo_apply_tenant_rls('appointments');
SELECT shifo_apply_tenant_rls('channel_accounts');
SELECT shifo_apply_tenant_rls('channel_identities');
SELECT shifo_apply_tenant_rls('conversations');
SELECT shifo_apply_tenant_rls('messages');
SELECT shifo_apply_tenant_rls('drafts');
SELECT shifo_apply_tenant_rls('import_rows');
SELECT shifo_apply_tenant_rls('outbox_events');
SELECT shifo_apply_tenant_rls('ai_runs');

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_logs_tenant_isolation ON audit_logs;
CREATE POLICY audit_logs_tenant_isolation ON audit_logs
  USING (clinic_id IS NOT NULL AND clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id IS NOT NULL AND clinic_id = current_setting('app.current_clinic_id', true));

-- Platform admins are global (no clinic_id). Keep readable only by owner/bypass roles.
ALTER TABLE platform_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_admins FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_admins_deny_app ON platform_admins;
CREATE POLICY platform_admins_deny_app ON platform_admins
  USING (false)
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION auth_lookup_user_for_login(p_identifier text)
RETURNS TABLE (
  id text,
  clinic_id text,
  password_hash text,
  role clinic_role,
  is_active boolean,
  full_name text,
  email text,
  phone_e164 text
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.id,
    u.clinic_id,
    u.password_hash,
    u.role,
    u.is_active,
    u.full_name,
    u.email,
    u.phone_e164
  FROM users u
  WHERE lower(u.email) = lower(p_identifier)
     OR u.phone_e164 = p_identifier
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION auth_lookup_user_for_login(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_lookup_user_for_login(text) TO shifo_app;

CREATE OR REPLACE FUNCTION auth_lookup_refresh_token(p_token_hash text)
RETURNS TABLE (
  id text,
  user_id text,
  clinic_id text,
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
    t.user_id,
    t.clinic_id,
    t.family_id,
    t.replaced_by_id,
    t.revoked_at,
    t.expires_at
  FROM refresh_tokens t
  WHERE t.token_hash = p_token_hash
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION auth_lookup_refresh_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_lookup_refresh_token(text) TO shifo_app;

DROP FUNCTION IF EXISTS shifo_apply_tenant_rls(text);
