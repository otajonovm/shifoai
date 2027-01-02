-- Super Admin panel: clinic plan/status/limits, admin auth tables, system events.
-- Admin reads go through SECURITY DEFINER helpers so shifo_app never needs BYPASSRLS
-- and never selects patient tables.

DO $$ BEGIN
  ALTER TYPE "audit_actor_type" ADD VALUE IF NOT EXISTS 'super_admin';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "clinic_plan" AS ENUM ('trial', 'start', 'pro');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "clinic_status" AS ENUM ('active', 'trial', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "plan" "clinic_plan" NOT NULL DEFAULT 'trial';
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "status" "clinic_status" NOT NULL DEFAULT 'trial';
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "trial_ends_at" TIMESTAMP(3);
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "daily_ai_usd_limit" DECIMAL(12,2) NOT NULL DEFAULT 5;
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "monthly_ai_usd_limit" DECIMAL(12,2) NOT NULL DEFAULT 50;
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "daily_ai_token_limit" INTEGER NOT NULL DEFAULT 500000;

UPDATE "clinics"
SET
  "status" = 'active',
  "plan" = CASE WHEN "plan" = 'trial' THEN 'start' ELSE "plan" END
WHERE "id" = 'clinic01nur';

ALTER TABLE "platform_admins" ALTER COLUMN "totp_secret_enc" DROP NOT NULL;
ALTER TABLE "platform_admins" ALTER COLUMN "totp_enabled" SET DEFAULT false;

CREATE TABLE IF NOT EXISTS "admin_refresh_tokens" (
  "id" TEXT NOT NULL,
  "admin_id" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "family_id" TEXT NOT NULL,
  "replaced_by_id" TEXT,
  "revoked_at" TIMESTAMP(3),
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_refresh_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "admin_refresh_tokens_token_hash_key" ON "admin_refresh_tokens"("token_hash");
CREATE UNIQUE INDEX IF NOT EXISTS "admin_refresh_tokens_replaced_by_id_key" ON "admin_refresh_tokens"("replaced_by_id");
CREATE INDEX IF NOT EXISTS "admin_refresh_tokens_family_id_idx" ON "admin_refresh_tokens"("family_id");
CREATE INDEX IF NOT EXISTS "admin_refresh_tokens_admin_id_idx" ON "admin_refresh_tokens"("admin_id");

CREATE TABLE IF NOT EXISTS "admin_login_challenges" (
  "id" TEXT NOT NULL,
  "admin_id" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_login_challenges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "admin_login_challenges_token_hash_key" ON "admin_login_challenges"("token_hash");
CREATE INDEX IF NOT EXISTS "admin_login_challenges_admin_id_idx" ON "admin_login_challenges"("admin_id");
CREATE INDEX IF NOT EXISTS "admin_login_challenges_expires_at_idx" ON "admin_login_challenges"("expires_at");

CREATE TABLE IF NOT EXISTS "system_events" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT,
  "source" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "error_code" TEXT,
  "summary" TEXT NOT NULL,
  "retryable" BOOLEAN NOT NULL DEFAULT false,
  "queue_name" TEXT,
  "job_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "system_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "system_events_created_at_idx" ON "system_events"("created_at");
CREATE INDEX IF NOT EXISTS "system_events_source_created_at_idx" ON "system_events"("source", "created_at");
CREATE INDEX IF NOT EXISTS "system_events_clinic_id_created_at_idx" ON "system_events"("clinic_id", "created_at");

DO $$ BEGIN
  ALTER TABLE "admin_refresh_tokens"
    ADD CONSTRAINT "admin_refresh_tokens_admin_id_fkey"
    FOREIGN KEY ("admin_id") REFERENCES "platform_admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "admin_login_challenges"
    ADD CONSTRAINT "admin_login_challenges_admin_id_fkey"
    FOREIGN KEY ("admin_id") REFERENCES "platform_admins"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "system_events"
    ADD CONSTRAINT "system_events_clinic_id_fkey"
    FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE admin_refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_refresh_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_refresh_tokens_deny_app ON admin_refresh_tokens;
CREATE POLICY admin_refresh_tokens_deny_app ON admin_refresh_tokens
  USING (false) WITH CHECK (false);

ALTER TABLE admin_login_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_login_challenges FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS admin_login_challenges_deny_app ON admin_login_challenges;
CREATE POLICY admin_login_challenges_deny_app ON admin_login_challenges
  USING (false) WITH CHECK (false);

ALTER TABLE system_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS system_events_deny_app ON system_events;
CREATE POLICY system_events_deny_app ON system_events
  USING (false) WITH CHECK (false);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE admin_refresh_tokens TO shifo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE admin_login_challenges TO shifo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE system_events TO shifo_app;

CREATE OR REPLACE FUNCTION admin_lookup_by_email(p_email text)
RETURNS TABLE (
  id text,
  email text,
  full_name text,
  password_hash text,
  totp_secret_enc text,
  totp_enabled boolean
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.id, a.email, a.full_name, a.password_hash, a.totp_secret_enc, a.totp_enabled
  FROM platform_admins a
  WHERE lower(a.email) = lower(p_email)
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION admin_lookup_by_id(p_id text)
RETURNS TABLE (
  id text,
  email text,
  full_name text,
  totp_secret_enc text,
  totp_enabled boolean
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT a.id, a.email, a.full_name, a.totp_secret_enc, a.totp_enabled
  FROM platform_admins a
  WHERE a.id = p_id
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION admin_set_totp(p_id text, p_secret_enc text, p_enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE platform_admins
  SET totp_secret_enc = p_secret_enc,
      totp_enabled = p_enabled,
      updated_at = CURRENT_TIMESTAMP
  WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION admin_insert_challenge(
  p_id text,
  p_admin_id text,
  p_token_hash text,
  p_purpose text,
  p_expires_at timestamptz
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO admin_login_challenges (id, admin_id, token_hash, purpose, expires_at)
  VALUES (p_id, p_admin_id, p_token_hash, p_purpose, p_expires_at);
$$;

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
  RETURNING c.id, c.admin_id, c.purpose, c.expires_at;
END;
$$;

CREATE OR REPLACE FUNCTION admin_insert_refresh(
  p_id text,
  p_admin_id text,
  p_token_hash text,
  p_family_id text,
  p_expires_at timestamptz
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO admin_refresh_tokens (id, admin_id, token_hash, family_id, expires_at)
  VALUES (p_id, p_admin_id, p_token_hash, p_family_id, p_expires_at);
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
  SELECT t.id, t.admin_id, t.family_id, t.replaced_by_id, t.revoked_at, t.expires_at
  FROM admin_refresh_tokens t
  WHERE t.token_hash = p_token_hash
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION admin_rotate_refresh(
  p_id text,
  p_next_id text,
  p_next_hash text,
  p_expires_at timestamptz
)
RETURNS TABLE (admin_id text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id text;
  v_family_id text;
  v_claimed int;
BEGIN
  SELECT t.admin_id, t.family_id INTO v_admin_id, v_family_id
  FROM admin_refresh_tokens t
  WHERE t.id = p_id
  LIMIT 1;

  IF v_admin_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE admin_refresh_tokens
  SET replaced_by_id = p_next_id,
      revoked_at = CURRENT_TIMESTAMP
  WHERE id = p_id
    AND replaced_by_id IS NULL
    AND revoked_at IS NULL;
  GET DIAGNOSTICS v_claimed = ROW_COUNT;

  IF v_claimed = 0 THEN
    UPDATE admin_refresh_tokens
    SET revoked_at = CURRENT_TIMESTAMP
    WHERE family_id = v_family_id
      AND revoked_at IS NULL;
    RETURN;
  END IF;

  INSERT INTO admin_refresh_tokens (id, admin_id, token_hash, family_id, expires_at)
  VALUES (p_next_id, v_admin_id, p_next_hash, v_family_id, p_expires_at);

  admin_id := v_admin_id;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION admin_revoke_refresh_family(p_family_id text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE admin_refresh_tokens
  SET revoked_at = CURRENT_TIMESTAMP
  WHERE family_id = p_family_id
    AND revoked_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION admin_clinic_slug_taken(p_slug text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS(SELECT 1 FROM clinics WHERE slug = p_slug);
$$;

CREATE OR REPLACE FUNCTION admin_owner_login_taken(p_login text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS(
    SELECT 1 FROM users
    WHERE lower(email) = lower(p_login)
       OR phone_e164 = p_login
  );
$$;

CREATE OR REPLACE FUNCTION admin_insert_system_event(
  p_id text,
  p_clinic_id text,
  p_source text,
  p_status text,
  p_error_code text,
  p_summary text,
  p_retryable boolean,
  p_queue_name text,
  p_job_id text
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO system_events (
    id, clinic_id, source, status, error_code, summary, retryable, queue_name, job_id
  ) VALUES (
    p_id, p_clinic_id, p_source, p_status, p_error_code, p_summary, p_retryable, p_queue_name, p_job_id
  );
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
    e.created_at
  FROM system_events e
  LEFT JOIN clinics c ON c.id = e.clinic_id
  WHERE e.created_at >= p_since
  ORDER BY e.created_at DESC
  LIMIT GREATEST(1, LEAST(p_limit, 100));
$$;

CREATE OR REPLACE FUNCTION admin_webhook_stats(p_since timestamptz)
RETURNS TABLE (total bigint, success bigint)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    count(*)::bigint,
    count(*) FILTER (WHERE status = 'success')::bigint
  FROM system_events
  WHERE source = 'telegram_webhook'
    AND created_at >= p_since;
$$;

CREATE OR REPLACE FUNCTION admin_error_stats(p_since timestamptz)
RETURNS TABLE (errors bigint, retried bigint)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    count(*) FILTER (WHERE status IN ('error', 'failed'))::bigint,
    count(*) FILTER (WHERE status = 'retried')::bigint
  FROM system_events
  WHERE created_at >= p_since;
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
    a.created_at,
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

CREATE OR REPLACE FUNCTION admin_ai_error_count(p_since timestamptz)
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::bigint
  FROM ai_runs
  WHERE status = 'error'
    AND created_at >= p_since;
$$;

REVOKE ALL ON FUNCTION admin_lookup_by_email(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_lookup_by_id(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_set_totp(text, text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_insert_challenge(text, text, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_consume_challenge(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_insert_refresh(text, text, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_lookup_refresh(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_rotate_refresh(text, text, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_revoke_refresh_family(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_clinic_slug_taken(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_owner_login_taken(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_insert_system_event(text, text, text, text, text, text, boolean, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_list_system_events(timestamptz, int) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_webhook_stats(timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_error_stats(timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_list_support_audit(int) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_ai_error_count(timestamptz) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION admin_lookup_by_email(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_lookup_by_id(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_set_totp(text, text, boolean) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_insert_challenge(text, text, text, text, timestamptz) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_consume_challenge(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_insert_refresh(text, text, text, text, timestamptz) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_lookup_refresh(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_rotate_refresh(text, text, text, timestamptz) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_revoke_refresh_family(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_clinic_slug_taken(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_owner_login_taken(text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_insert_system_event(text, text, text, text, text, text, boolean, text, text) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_list_system_events(timestamptz, int) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_webhook_stats(timestamptz) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_error_stats(timestamptz) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_list_support_audit(int) TO shifo_app;
GRANT EXECUTE ON FUNCTION admin_ai_error_count(timestamptz) TO shifo_app;
