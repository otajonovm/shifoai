-- Follow-up guards for Recall / Smart Calendar. Earlier migrations may already
-- be applied in production, so this file only adds new constraints and helpers.

CREATE OR REPLACE FUNCTION list_clinic_ids()
RETURNS TABLE (clinic_id text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM clinics;
$$;

REVOKE ALL ON FUNCTION list_clinic_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION list_clinic_ids() TO shifo_app;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "waitlist_entries"
    WHERE "status" IN ('waiting', 'eligible', 'offered')
    GROUP BY "clinic_id", "patient_id", COALESCE("service_id", '')
    HAVING COUNT(*) > 1
  ) THEN
    DROP INDEX IF EXISTS "waitlist_entries_active_patient_service_key";
    CREATE UNIQUE INDEX "waitlist_entries_active_patient_service_key"
      ON "waitlist_entries"("clinic_id", "patient_id", COALESCE("service_id", ''))
      WHERE "status" IN ('waiting', 'eligible', 'offered');
  END IF;
END
$$;
