-- Per-clinic doctor writing-style profile. Stores anonymized style JSON only.

CREATE TABLE IF NOT EXISTS "clinic_style_profiles" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "profile_json" JSONB NOT NULL DEFAULT '{}',
  "sample_count" INTEGER NOT NULL DEFAULT 0,
  "custom_notes" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "clinic_style_profiles_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'clinic_style_profiles_clinic_id_fkey'
  ) THEN
    ALTER TABLE "clinic_style_profiles"
      ADD CONSTRAINT "clinic_style_profiles_clinic_id_fkey"
      FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS "clinic_style_profiles_clinic_id_key"
  ON "clinic_style_profiles"("clinic_id");

ALTER TABLE clinic_style_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_style_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS clinic_style_profiles_tenant_isolation ON clinic_style_profiles;
CREATE POLICY clinic_style_profiles_tenant_isolation ON clinic_style_profiles
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE clinic_style_profiles TO shifo_app;
