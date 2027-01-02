CREATE TABLE IF NOT EXISTS "clinic_features" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "feature_key" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL,
  "updated_by" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "clinic_features_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "clinic_features_clinic_id_feature_key_key"
  ON "clinic_features"("clinic_id", "feature_key");
CREATE INDEX IF NOT EXISTS "clinic_features_clinic_id_idx" ON "clinic_features"("clinic_id");

DO $$ BEGIN
  ALTER TABLE "clinic_features"
    ADD CONSTRAINT "clinic_features_clinic_id_fkey"
    FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE clinic_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_features FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS clinic_features_tenant_isolation ON clinic_features;
CREATE POLICY clinic_features_tenant_isolation ON clinic_features
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE clinic_features TO shifo_app;
