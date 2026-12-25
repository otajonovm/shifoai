-- Post-visit checkout amounts, clinical notes, digest preferences, and
-- idempotent morning/evening digest deliveries.

ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "paid_amount_uzs" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "debt_amount_uzs" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "clinical_note" TEXT;

CREATE INDEX IF NOT EXISTS "appointments_clinic_id_debt_amount_uzs_idx"
  ON "appointments"("clinic_id", "debt_amount_uzs");

ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "notify_morning_digest" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "notify_evening_digest" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "morning_digest_time" TEXT NOT NULL DEFAULT '08:30';
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "evening_digest_time" TEXT NOT NULL DEFAULT '20:30';

CREATE TABLE IF NOT EXISTS "digest_deliveries" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "digest_type" TEXT NOT NULL,
  "tashkent_date" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'queued',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sent_at" TIMESTAMP(3),
  CONSTRAINT "digest_deliveries_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'digest_deliveries_clinic_id_fkey'
  ) THEN
    ALTER TABLE "digest_deliveries"
      ADD CONSTRAINT "digest_deliveries_clinic_id_fkey"
      FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS "digest_deliveries_clinic_id_user_id_digest_type_tashkent_date_key"
  ON "digest_deliveries"("clinic_id", "user_id", "digest_type", "tashkent_date");
CREATE INDEX IF NOT EXISTS "digest_deliveries_clinic_id_tashkent_date_idx"
  ON "digest_deliveries"("clinic_id", "tashkent_date");

ALTER TABLE digest_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE digest_deliveries FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS digest_deliveries_tenant_isolation ON digest_deliveries;
CREATE POLICY digest_deliveries_tenant_isolation ON digest_deliveries
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE digest_deliveries TO shifo_app;

-- Lists linked doctors for digest fan-out without a tenant JWT.
-- Returns clinic/user/chat ids and digest flags only. No patient PII.
CREATE OR REPLACE FUNCTION list_doctor_digest_targets()
RETURNS TABLE (
  clinic_id text,
  user_id text,
  telegram_chat_id bigint,
  notify_morning_digest boolean,
  notify_evening_digest boolean,
  morning_digest_time text,
  evening_digest_time text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    u.clinic_id,
    u.id AS user_id,
    u.telegram_chat_id,
    c.notify_morning_digest,
    c.notify_evening_digest,
    c.morning_digest_time,
    c.evening_digest_time
  FROM users u
  INNER JOIN clinics c ON c.id = u.clinic_id
  WHERE u.is_active = true
    AND u.telegram_chat_id IS NOT NULL;
$$;

REVOKE ALL ON FUNCTION list_doctor_digest_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION list_doctor_digest_targets() TO shifo_app;
