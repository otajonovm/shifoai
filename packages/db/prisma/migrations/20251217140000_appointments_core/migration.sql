-- Appointments core fields + RLS force for shifo_app.
-- Overlap protection is enforced in the API with a clinic advisory lock + conflict check
-- (PostgreSQL EXCLUDE on tstzrange is not IMMUTABLE without custom wrappers).

ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "service_id" TEXT;
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "buffer_minutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "cancelled_reason" TEXT;
ALTER TABLE "appointments" ADD COLUMN IF NOT EXISTS "created_by" TEXT;

UPDATE "appointments"
SET "ends_at" = "starts_at" + interval '30 minutes'
WHERE "ends_at" IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'appointments_service_id_fkey'
  ) THEN
    ALTER TABLE "appointments"
      ADD CONSTRAINT "appointments_service_id_fkey"
      FOREIGN KEY ("service_id") REFERENCES "services"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS "appointments_clinic_id_status_idx"
  ON "appointments"("clinic_id", "status");

CREATE INDEX IF NOT EXISTS "appointments_clinic_id_starts_at_ends_at_idx"
  ON "appointments"("clinic_id", "starts_at", "ends_at");

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS appointments_tenant_isolation ON appointments;
CREATE POLICY appointments_tenant_isolation ON appointments
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE appointments TO shifo_app;
