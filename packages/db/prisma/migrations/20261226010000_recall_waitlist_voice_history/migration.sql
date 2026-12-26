CREATE TYPE "recall_task_status" AS ENUM (
  'pending', 'awaiting_approval', 'approved', 'sent', 'responded',
  'booked', 'completed', 'skipped', 'failed', 'opted_out'
);
CREATE TYPE "waitlist_status" AS ENUM (
  'waiting', 'eligible', 'offered', 'booked', 'expired', 'paused', 'cancelled'
);
CREATE TYPE "slot_offer_status" AS ENUM (
  'offered', 'accepted', 'declined', 'expired', 'cancelled', 'superseded'
);
CREATE TYPE "appointment_hold_status" AS ENUM (
  'active', 'released', 'consumed', 'expired'
);

CREATE TABLE "recall_rules" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "delay_days" INTEGER NOT NULL DEFAULT 0,
  "min_interval_days" INTEGER NOT NULL DEFAULT 30,
  "max_attempts" INTEGER NOT NULL DEFAULT 3,
  "approval_mode" TEXT NOT NULL DEFAULT 'manual',
  "message_style" TEXT NOT NULL DEFAULT 'professional',
  "allowed_channels" JSONB NOT NULL DEFAULT '["telegram"]',
  "allowed_time_from" TEXT NOT NULL DEFAULT '09:00',
  "allowed_time_to" TEXT NOT NULL DEFAULT '18:00',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "recall_rules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recall_rules_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "recall_rules_clinic_reason_key" UNIQUE ("clinic_id", "reason")
);

CREATE TABLE "recall_tasks" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "patient_id" TEXT NOT NULL,
  "appointment_id" TEXT,
  "visit_id" TEXT,
  "reason" TEXT NOT NULL,
  "dedupe_key" TEXT NOT NULL,
  "scheduled_at" TIMESTAMP(3) NOT NULL,
  "status" "recall_task_status" NOT NULL DEFAULT 'pending',
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "last_contacted_at" TIMESTAMP(3),
  "response" TEXT,
  "booked_appointment_id" TEXT,
  "message_preview" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "recall_tasks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recall_tasks_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "recall_tasks_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "recall_tasks_clinic_dedupe_key" UNIQUE ("clinic_id", "dedupe_key")
);

CREATE TABLE "recall_logs" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "task_id" TEXT NOT NULL,
  "patient_id" TEXT NOT NULL,
  "event_type" TEXT NOT NULL,
  "channel" TEXT,
  "status" TEXT NOT NULL,
  "details" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "recall_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "recall_logs_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "recall_logs_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "recall_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "recall_logs_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "patient_contact_preferences" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "patient_id" TEXT NOT NULL,
  "allowed_channels" JSONB NOT NULL DEFAULT '["telegram"]',
  "consent_recall" BOOLEAN NOT NULL DEFAULT false,
  "consent_smart_fill" BOOLEAN NOT NULL DEFAULT false,
  "opted_out_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "patient_contact_preferences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_contact_preferences_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "patient_contact_preferences_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "patient_contact_preferences_patient_id_key" UNIQUE ("patient_id")
);

CREATE TABLE "waitlist_entries" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "patient_id" TEXT NOT NULL,
  "service_id" TEXT,
  "duration_minutes" INTEGER NOT NULL,
  "preferred_days" JSONB NOT NULL DEFAULT '[]',
  "preferred_time_from" TEXT NOT NULL DEFAULT '09:00',
  "preferred_time_to" TEXT NOT NULL DEFAULT '18:00',
  "available_from" TIMESTAMP(3) NOT NULL,
  "available_until" TIMESTAMP(3) NOT NULL,
  "priority" INTEGER NOT NULL DEFAULT 0,
  "reason" TEXT,
  "channel" TEXT NOT NULL DEFAULT 'telegram',
  "status" "waitlist_status" NOT NULL DEFAULT 'waiting',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "waitlist_entries_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "waitlist_entries_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "waitlist_entries_duration_check" CHECK ("duration_minutes" > 0),
  CONSTRAINT "waitlist_entries_window_check" CHECK ("available_from" <= "available_until")
);

CREATE TABLE "slot_offers" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "patient_id" TEXT NOT NULL,
  "waitlist_entry_id" TEXT NOT NULL,
  "slot_start" TIMESTAMP(3) NOT NULL,
  "slot_end" TIMESTAMP(3) NOT NULL,
  "token_hash" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "status" "slot_offer_status" NOT NULL DEFAULT 'offered',
  "expires_at" TIMESTAMP(3) NOT NULL,
  "responded_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "slot_offers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "slot_offers_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "slot_offers_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "slot_offers_waitlist_entry_id_fkey" FOREIGN KEY ("waitlist_entry_id") REFERENCES "waitlist_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "slot_offers_token_hash_key" UNIQUE ("token_hash"),
  CONSTRAINT "slot_offers_window_check" CHECK ("slot_start" < "slot_end")
);

CREATE TABLE "appointment_holds" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "slot_start" TIMESTAMP(3) NOT NULL,
  "slot_end" TIMESTAMP(3) NOT NULL,
  "offer_id" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "status" "appointment_hold_status" NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "appointment_holds_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "appointment_holds_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "appointment_holds_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "slot_offers"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "appointment_holds_window_check" CHECK ("slot_start" < "slot_end")
);

CREATE TABLE "booking_logs" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "patient_id" TEXT NOT NULL,
  "appointment_id" TEXT,
  "offer_id" TEXT,
  "event_type" TEXT NOT NULL,
  "details" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "booking_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "booking_logs_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "booking_logs_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "voice_action_history" (
  "id" TEXT NOT NULL,
  "clinic_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "telegram_user_id" BIGINT NOT NULL,
  "message_id" TEXT,
  "intent" TEXT NOT NULL,
  "entity_type" TEXT,
  "entity_id" TEXT,
  "action_summary" TEXT NOT NULL,
  "confirmation_status" TEXT NOT NULL,
  "execution_status" TEXT NOT NULL,
  "error_message" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "executed_at" TIMESTAMP(3),
  CONSTRAINT "voice_action_history_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "voice_action_history_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "recall_tasks_clinic_id_status_scheduled_at_idx" ON "recall_tasks"("clinic_id", "status", "scheduled_at");
CREATE INDEX "recall_tasks_patient_id_last_contacted_at_idx" ON "recall_tasks"("patient_id", "last_contacted_at");
CREATE INDEX "recall_logs_clinic_id_created_at_idx" ON "recall_logs"("clinic_id", "created_at");
CREATE INDEX "recall_logs_task_id_created_at_idx" ON "recall_logs"("task_id", "created_at");
CREATE INDEX "patient_contact_preferences_clinic_id_patient_id_idx" ON "patient_contact_preferences"("clinic_id", "patient_id");
CREATE INDEX "waitlist_entries_clinic_id_status_priority_idx" ON "waitlist_entries"("clinic_id", "status", "priority");
CREATE INDEX "waitlist_entries_patient_id_status_idx" ON "waitlist_entries"("patient_id", "status");
CREATE INDEX "slot_offers_clinic_id_status_expires_at_idx" ON "slot_offers"("clinic_id", "status", "expires_at");
CREATE INDEX "slot_offers_waitlist_entry_id_status_idx" ON "slot_offers"("waitlist_entry_id", "status");
CREATE INDEX "appointment_holds_clinic_id_slot_start_slot_end_status_idx" ON "appointment_holds"("clinic_id", "slot_start", "slot_end", "status");
CREATE INDEX "appointment_holds_offer_id_status_idx" ON "appointment_holds"("offer_id", "status");
CREATE INDEX "booking_logs_clinic_id_created_at_idx" ON "booking_logs"("clinic_id", "created_at");
CREATE INDEX "booking_logs_patient_id_created_at_idx" ON "booking_logs"("patient_id", "created_at");
CREATE INDEX "voice_action_history_clinic_id_created_at_idx" ON "voice_action_history"("clinic_id", "created_at");
CREATE INDEX "voice_action_history_user_id_created_at_idx" ON "voice_action_history"("user_id", "created_at");
CREATE UNIQUE INDEX "voice_action_history_clinic_id_telegram_user_id_message_id_key"
  ON "voice_action_history"("clinic_id", "telegram_user_id", "message_id");


ALTER TABLE recall_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE recall_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE recall_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_contact_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE waitlist_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE slot_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointment_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_action_history ENABLE ROW LEVEL SECURITY;

ALTER TABLE recall_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE recall_tasks FORCE ROW LEVEL SECURITY;
ALTER TABLE recall_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_contact_preferences FORCE ROW LEVEL SECURITY;
ALTER TABLE waitlist_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE slot_offers FORCE ROW LEVEL SECURITY;
ALTER TABLE appointment_holds FORCE ROW LEVEL SECURITY;
ALTER TABLE booking_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE voice_action_history FORCE ROW LEVEL SECURITY;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'recall_rules','recall_tasks','recall_logs','patient_contact_preferences',
    'waitlist_entries','slot_offers','appointment_holds','booking_logs','voice_action_history'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', table_name || '_tenant_isolation', table_name);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (clinic_id = current_setting(''app.current_clinic_id'', true)) WITH CHECK (clinic_id = current_setting(''app.current_clinic_id'', true))',
      table_name || '_tenant_isolation',
      table_name
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO shifo_app', table_name);
  END LOOP;
END
$$;
