-- Short-lived doctor-bot confirmation cards for mutating voice/text commands.
-- Payload can contain patient identifiers shown to the linked doctor.
-- Application code must not log payload contents.

CREATE TABLE IF NOT EXISTS "doctor_bot_pending_actions" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "telegram_user_id" BIGINT NOT NULL,
  "telegram_chat_id" BIGINT NOT NULL,
  "payload" JSONB NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "consumed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "doctor_bot_pending_actions_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'doctor_bot_pending_actions_clinic_id_fkey'
  ) THEN
    ALTER TABLE "doctor_bot_pending_actions"
      ADD CONSTRAINT "doctor_bot_pending_actions_clinic_id_fkey"
      FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS "doctor_bot_pending_actions_clinic_id_expires_at_idx"
  ON "doctor_bot_pending_actions"("clinic_id", "expires_at");
CREATE INDEX IF NOT EXISTS "doctor_bot_pending_actions_telegram_user_id_idx"
  ON "doctor_bot_pending_actions"("telegram_user_id");

ALTER TABLE doctor_bot_pending_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_bot_pending_actions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS doctor_bot_pending_actions_tenant_isolation ON doctor_bot_pending_actions;
CREATE POLICY doctor_bot_pending_actions_tenant_isolation ON doctor_bot_pending_actions
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE doctor_bot_pending_actions TO shifo_app;
