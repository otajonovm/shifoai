-- PR-4: ai_runs enrichment, notification_deliveries, clinic notification settings + RLS.

DO $$ BEGIN
  CREATE TYPE "ai_run_status" AS ENUM ('success', 'error', 'rate_limited');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "notification_event_type" AS ENUM ('new_ai_booking', 'handoff_requested', 'emergency_103');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "notification_delivery_status" AS ENUM ('queued', 'sent', 'failed', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "daily_ai_run_limit" INTEGER NOT NULL DEFAULT 500;
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "doctor_telegram_chat_id" TEXT;
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "notify_on_booking" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "notify_on_handoff" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "clinics" ADD COLUMN IF NOT EXISTS "notify_on_emergency" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "conversation_id" TEXT;
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "provider" TEXT NOT NULL DEFAULT 'mock';
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "model" TEXT NOT NULL DEFAULT 'mock';
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "prompt_tokens" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "completion_tokens" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "total_tokens" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "estimated_cost_usd" DECIMAL(12,6) NOT NULL DEFAULT 0;
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "latency_ms" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "status" "ai_run_status" NOT NULL DEFAULT 'success';
ALTER TABLE "ai_runs" ADD COLUMN IF NOT EXISTS "error_code" TEXT;

-- Backfill token mirrors from legacy columns.
UPDATE "ai_runs"
SET
  "prompt_tokens" = COALESCE(NULLIF("prompt_tokens", 0), "input_tokens"),
  "completion_tokens" = COALESCE(NULLIF("completion_tokens", 0), "output_tokens"),
  "total_tokens" = COALESCE(NULLIF("total_tokens", 0), "input_tokens" + "output_tokens");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ai_runs_conversation_id_fkey'
  ) THEN
    ALTER TABLE "ai_runs"
      ADD CONSTRAINT "ai_runs_conversation_id_fkey"
      FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS "ai_runs_clinic_id_status_idx" ON "ai_runs"("clinic_id", "status");

CREATE TABLE IF NOT EXISTS "notification_deliveries" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "event_type" "notification_event_type" NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'doctor_telegram',
  "recipient_id" TEXT,
  "payload_summary" TEXT NOT NULL,
  "status" "notification_delivery_status" NOT NULL DEFAULT 'queued',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sent_at" TIMESTAMP(3),
  CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'notification_deliveries_clinic_id_fkey'
  ) THEN
    ALTER TABLE "notification_deliveries"
      ADD CONSTRAINT "notification_deliveries_clinic_id_fkey"
      FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS "notification_deliveries_clinic_id_created_at_idx"
  ON "notification_deliveries"("clinic_id", "created_at");
CREATE INDEX IF NOT EXISTS "notification_deliveries_clinic_id_status_idx"
  ON "notification_deliveries"("clinic_id", "status");

ALTER TABLE ai_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ai_runs_tenant_isolation ON ai_runs;
CREATE POLICY ai_runs_tenant_isolation ON ai_runs
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

ALTER TABLE notification_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_deliveries FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS notification_deliveries_tenant_isolation ON notification_deliveries;
CREATE POLICY notification_deliveries_tenant_isolation ON notification_deliveries
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ai_runs TO shifo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE notification_deliveries TO shifo_app;
