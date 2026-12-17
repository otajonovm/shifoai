-- Conversations / messages core + channel_connections + RLS force.

DO $$ BEGIN
  CREATE TYPE "conversation_channel" AS ENUM ('telegram_business', 'demo', 'instagram', 'whatsapp');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "conversation_status" AS ENUM ('ai_active', 'handed_off', 'resolved');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "message_sender_type" AS ENUM ('patient', 'ai', 'doctor', 'system');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "channel_connection_status" AS ENUM ('active', 'disconnected', 'pending');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "channel_connections" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "channel" "conversation_channel" NOT NULL DEFAULT 'telegram_business',
  "business_connection_id" TEXT,
  "bot_username" TEXT,
  "status" "channel_connection_status" NOT NULL DEFAULT 'pending',
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "channel_connections_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'channel_connections_clinic_id_fkey'
  ) THEN
    ALTER TABLE "channel_connections"
      ADD CONSTRAINT "channel_connections_clinic_id_fkey"
      FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS "channel_connections_clinic_id_channel_business_connection_id_key"
  ON "channel_connections"("clinic_id", "channel", "business_connection_id");
CREATE INDEX IF NOT EXISTS "channel_connections_clinic_id_status_idx"
  ON "channel_connections"("clinic_id", "status");

-- Conversations: make channel_account_id optional and add PR-3 fields.
ALTER TABLE "conversations" ALTER COLUMN "channel_account_id" DROP NOT NULL;

ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "channel" "conversation_channel" NOT NULL DEFAULT 'demo';
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "external_chat_id" TEXT;
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "external_business_connection_id" TEXT;
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "external_user_name" TEXT;
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "status" "conversation_status" NOT NULL DEFAULT 'ai_active';
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "handoff_reason" TEXT;
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "handoff_at" TIMESTAMP(3);
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "last_patient_message_at" TIMESTAMP(3);
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "last_message_at" TIMESTAMP(3);
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "unread_count" INTEGER NOT NULL DEFAULT 0;

UPDATE "conversations"
SET "external_chat_id" = COALESCE("external_chat_id", "external_thread_id", "id")
WHERE "external_chat_id" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "conversations_clinic_id_channel_external_chat_id_key"
  ON "conversations"("clinic_id", "channel", "external_chat_id");
CREATE INDEX IF NOT EXISTS "conversations_clinic_id_status_idx"
  ON "conversations"("clinic_id", "status");
CREATE INDEX IF NOT EXISTS "conversations_clinic_id_last_message_at_idx"
  ON "conversations"("clinic_id", "last_message_at");

-- Messages: sender + metadata + idempotent external id.
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "sender_type" "message_sender_type" NOT NULL DEFAULT 'patient';
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "metadata" JSONB NOT NULL DEFAULT '{}';

CREATE UNIQUE INDEX IF NOT EXISTS "messages_clinic_id_external_message_id_key"
  ON "messages"("clinic_id", "external_message_id");

-- RLS for new + updated tables (shifo_app NOBYPASSRLS pattern).
ALTER TABLE channel_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE channel_connections FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS channel_connections_tenant_isolation ON channel_connections;
CREATE POLICY channel_connections_tenant_isolation ON channel_connections
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS conversations_tenant_isolation ON conversations;
CREATE POLICY conversations_tenant_isolation ON conversations
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS messages_tenant_isolation ON messages;
CREATE POLICY messages_tenant_isolation ON messages
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE channel_connections TO shifo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE conversations TO shifo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE messages TO shifo_app;
