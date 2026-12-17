-- Runs only on first database init (empty volume).
-- Owner role: POSTGRES_USER (shifo) — migrations / seed / admin.
-- App role: shifo_app — NOSUPERUSER NOBYPASSRLS for runtime queries.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'shifo_app') THEN
    CREATE ROLE shifo_app LOGIN PASSWORD 'shifo_app' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END
$$;

-- Owner role used by DIRECT_URL can bootstrap data despite FORCE RLS.
ALTER ROLE shifo BYPASSRLS;

GRANT CONNECT ON DATABASE shifoai TO shifo_app;
GRANT USAGE ON SCHEMA public TO shifo_app;
