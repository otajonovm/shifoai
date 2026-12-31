DO $$ BEGIN
  CREATE TYPE "message_delivery_status" AS ENUM ('pending', 'sent', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "messages"
  ADD COLUMN IF NOT EXISTS "delivery_status" "message_delivery_status" NOT NULL DEFAULT 'sent';
