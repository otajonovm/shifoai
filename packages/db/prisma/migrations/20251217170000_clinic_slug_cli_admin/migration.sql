-- PR-5: clinic.slug for pilot CLI + cli_admin audit actor.

DO $$ BEGIN
  ALTER TYPE "audit_actor_type" ADD VALUE IF NOT EXISTS 'cli_admin';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "slug" TEXT;

UPDATE "clinics"
SET "slug" = "id"
WHERE "slug" IS NULL OR "slug" = '';

ALTER TABLE "clinics" ALTER COLUMN "slug" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'clinics_slug_key'
  ) THEN
    ALTER TABLE "clinics" ADD CONSTRAINT "clinics_slug_key" UNIQUE ("slug");
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS "clinics_slug_key" ON "clinics"("slug");
