-- Per-clinic Instagram Business/Creator connection. Tokens stay encrypted.
-- Webhook lookup returns only a clinic id so the app role can write inside withClinic().

CREATE TYPE "instagram_connection_status" AS ENUM ('connected', 'disconnected', 'error');

CREATE TABLE IF NOT EXISTS "instagram_connections" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "ig_account_id" TEXT NOT NULL,
  "ig_user_id" TEXT,
  "username" TEXT,
  "display_name" TEXT,
  "access_token_enc" TEXT,
  "token_expires_at" TIMESTAMP(3),
  "status" "instagram_connection_status" NOT NULL DEFAULT 'disconnected',
  "is_enabled" BOOLEAN NOT NULL DEFAULT true,
  "webhook_subscribed" BOOLEAN NOT NULL DEFAULT false,
  "last_webhook_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "instagram_connections_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'instagram_connections_clinic_id_fkey'
  ) THEN
    ALTER TABLE "instagram_connections"
      ADD CONSTRAINT "instagram_connections_clinic_id_fkey"
      FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS "instagram_connections_clinic_id_key"
  ON "instagram_connections"("clinic_id");
CREATE UNIQUE INDEX IF NOT EXISTS "instagram_connections_ig_account_id_key"
  ON "instagram_connections"("ig_account_id");
CREATE INDEX IF NOT EXISTS "instagram_connections_clinic_id_status_idx"
  ON "instagram_connections"("clinic_id", "status");

ALTER TABLE instagram_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE instagram_connections FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS instagram_connections_tenant_isolation ON instagram_connections;
CREATE POLICY instagram_connections_tenant_isolation ON instagram_connections
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE instagram_connections TO shifo_app;

CREATE OR REPLACE FUNCTION instagram_lookup_account(p_ig_account_id text)
RETURNS TABLE (clinic_id text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.clinic_id
  FROM instagram_connections c
  WHERE c.ig_account_id = p_ig_account_id
    AND p_ig_account_id <> ''
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION instagram_lookup_account(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION instagram_lookup_account(text) TO shifo_app;
