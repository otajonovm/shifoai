-- Patient profile fields, doctor notes, trigram search, RLS.

ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "birth_year" INTEGER;
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "gender" TEXT;
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "allergies" TEXT;
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "medical_notes" TEXT;
ALTER TABLE "patients" ADD COLUMN IF NOT EXISTS "family_relation" TEXT;

CREATE INDEX IF NOT EXISTS "patients_clinic_id_created_at_idx" ON "patients"("clinic_id", "created_at");

CREATE TABLE IF NOT EXISTS "patient_notes" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "author_id" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "patient_notes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "patient_notes_clinic_id_patient_id_created_at_idx"
  ON "patient_notes"("clinic_id", "patient_id", "created_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'patient_notes_clinic_id_fkey'
  ) THEN
    ALTER TABLE "patient_notes"
      ADD CONSTRAINT "patient_notes_clinic_id_fkey"
      FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'patient_notes_patient_id_fkey'
  ) THEN
    ALTER TABLE "patient_notes"
      ADD CONSTRAINT "patient_notes_patient_id_fkey"
      FOREIGN KEY ("patient_id") REFERENCES "patients"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS patients_full_name_trgm_idx
  ON patients USING GIN (full_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS patients_phone_e164_trgm_idx
  ON patients USING GIN (phone_e164 gin_trgm_ops);

ALTER TABLE patient_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_notes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS patient_notes_tenant_isolation ON patient_notes;
CREATE POLICY patient_notes_tenant_isolation ON patient_notes
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE patient_notes TO shifo_app;
