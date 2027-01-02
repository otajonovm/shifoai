-- Reference only. Apply in production out of band.
-- Local docker-compose does not create this role.
--
-- Super-admin database access is a separate PostgreSQL role. It cannot
-- bypass row level security and cannot read patient tables. Metrics and
-- support actions go through SECURITY DEFINER functions that return
-- aggregates and write audit_logs with actor type 'support'.

CREATE ROLE shifo_admin NOBYPASSRLS;

REVOKE ALL PRIVILEGES ON TABLE
  patients,
  conversations,
  messages,
  appointments,
  drafts,
  import_rows,
  doctor_bot_pending_actions,
  digest_deliveries,
  recall_tasks,
  recall_logs,
  patient_contact_preferences,
  waitlist_entries,
  slot_offers,
  appointment_holds,
  booking_logs,
  voice_action_history
FROM shifo_admin;

-- Do not GRANT shifo_admin SELECT, INSERT, UPDATE, or DELETE on
-- patients, conversations, messages, appointments, drafts, or import_rows.
-- Grant clinic metadata (clinics, and non-PII columns) separately.
--
REVOKE ALL PRIVILEGES ON TABLE
  platform_admins,
  admin_refresh_tokens,
  admin_login_challenges
FROM shifo_admin;

-- Runtime Super Admin HTTP handlers use DATABASE_URL (shifo_app) plus
-- SECURITY DEFINER helpers from migration 20270102180000_super_admin_panel.
-- Those helpers return clinic metadata, aggregates, and support writes.
-- They never select patients, conversations, or messages.

-- Example shape for an aggregate. Replace the body with the real query.
-- CREATE FUNCTION admin_ai_run_totals(target_clinic_id text)
-- RETURNS TABLE (runs bigint, cost_uzs bigint)
-- LANGUAGE sql
-- SECURITY DEFINER
-- SET search_path = public
-- AS $$
--   SELECT count(*)::bigint, coalesce(sum(cost_uzs), 0)::bigint
--   FROM ai_runs
--   WHERE clinic_id = target_clinic_id;
-- $$;
