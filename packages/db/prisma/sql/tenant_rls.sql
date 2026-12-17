-- Reference only. Prisma does not enable RLS from schema.prisma.
-- Not applied by local docker-compose.
--
-- Application transactions call:
--   SELECT set_config('app.current_clinic_id', clinic_id, true);
-- via withClinic() in @shifoai/db before reading or writing tenant rows.
-- The third argument keeps the setting local to the transaction.

ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE patients FORCE ROW LEVEL SECURITY;

CREATE POLICY patients_tenant_isolation ON patients
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

-- Apply the same ENABLE, FORCE, and POLICY pattern to:
-- users, branches, services, working_hours, refresh_tokens, telegram_link_tokens,
-- appointments, channel_accounts, channel_identities,
-- conversations, messages, drafts, import_rows,
-- outbox_events, ai_runs, audit_logs.
--
-- platform_admins has no clinic_id and is not a tenant table.
