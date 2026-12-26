ALTER TABLE "recall_tasks"
  ADD COLUMN IF NOT EXISTS "delivery_status" TEXT NOT NULL DEFAULT 'queued',
  ADD COLUMN IF NOT EXISTS "external_message_id" TEXT,
  ADD COLUMN IF NOT EXISTS "delivery_error" TEXT,
  ADD COLUMN IF NOT EXISTS "next_retry_at" TIMESTAMP(3);

ALTER TABLE "waitlist_entries"
  ADD COLUMN IF NOT EXISTS "preferred_doctor_id" TEXT,
  ADD COLUMN IF NOT EXISTS "allowed_doctor_ids" JSONB NOT NULL DEFAULT '[]';

ALTER TABLE "slot_offers"
  ADD COLUMN IF NOT EXISTS "idempotency_key" TEXT;

ALTER TABLE "doctor_bot_pending_actions"
  ADD COLUMN IF NOT EXISTS "state" TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS "error_message" TEXT,
  ADD COLUMN IF NOT EXISTS "executed_at" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "slot_offers_idempotency_key_key"
  ON "slot_offers"("idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "waitlist_entries"
    WHERE "status" IN ('waiting', 'eligible', 'offered')
    GROUP BY "clinic_id", "patient_id", "service_id"
    HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "waitlist_entries_active_patient_service_key"
      ON "waitlist_entries"("clinic_id", "patient_id", "service_id")
      WHERE "status" IN ('waiting', 'eligible', 'offered');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "slot_offers"
    WHERE "status" = 'offered'
    GROUP BY "clinic_id", "waitlist_entry_id", "slot_start", "slot_end"
    HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "slot_offers_active_waitlist_slot_key"
      ON "slot_offers"("clinic_id", "waitlist_entry_id", "slot_start", "slot_end")
      WHERE "status" = 'offered';
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "booking_logs"
    WHERE "offer_id" IS NOT NULL AND "event_type" = 'booking.confirmed'
    GROUP BY "clinic_id", "offer_id", "event_type"
    HAVING COUNT(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS "booking_logs_confirmed_offer_key"
      ON "booking_logs"("clinic_id", "offer_id", "event_type")
      WHERE "offer_id" IS NOT NULL AND "event_type" = 'booking.confirmed';
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recall_tasks_appointment_id_fkey'
  ) AND NOT EXISTS (
    SELECT 1 FROM "recall_tasks" rt
    LEFT JOIN "appointments" a ON a."id" = rt."appointment_id"
    WHERE rt."appointment_id" IS NOT NULL AND a."id" IS NULL
  ) THEN
    ALTER TABLE "recall_tasks"
      ADD CONSTRAINT "recall_tasks_appointment_id_fkey"
      FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'waitlist_entries_service_id_fkey'
  ) AND NOT EXISTS (
    SELECT 1 FROM "waitlist_entries" w
    LEFT JOIN "services" s ON s."id" = w."service_id"
    WHERE w."service_id" IS NOT NULL AND s."id" IS NULL
  ) THEN
    ALTER TABLE "waitlist_entries"
      ADD CONSTRAINT "waitlist_entries_service_id_fkey"
      FOREIGN KEY ("service_id") REFERENCES "services"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'booking_logs_appointment_id_fkey'
  ) AND NOT EXISTS (
    SELECT 1 FROM "booking_logs" b
    LEFT JOIN "appointments" a ON a."id" = b."appointment_id"
    WHERE b."appointment_id" IS NOT NULL AND a."id" IS NULL
  ) THEN
    ALTER TABLE "booking_logs"
      ADD CONSTRAINT "booking_logs_appointment_id_fkey"
      FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'booking_logs_offer_id_fkey'
  ) AND NOT EXISTS (
    SELECT 1 FROM "booking_logs" b
    LEFT JOIN "slot_offers" o ON o."id" = b."offer_id"
    WHERE b."offer_id" IS NOT NULL AND o."id" IS NULL
  ) THEN
    ALTER TABLE "booking_logs"
      ADD CONSTRAINT "booking_logs_offer_id_fkey"
      FOREIGN KEY ("offer_id") REFERENCES "slot_offers"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;
