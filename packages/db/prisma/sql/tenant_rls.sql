-- Applied by prisma migration 20251217110000_rls_shifo_app.
-- Application transactions call:
--   SELECT set_config('app.current_clinic_id', clinic_id, true);
-- via withClinic() in @shifoai/db before reading or writing tenant rows.
--
-- Runtime role: shifo_app (NOSUPERUSER NOBYPASSRLS)
-- Owner/migrate role: DIRECT_URL user (docker init may set BYPASSRLS)

ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE patients FORCE ROW LEVEL SECURITY;
CREATE POLICY patients_tenant_isolation ON patients
  USING (clinic_id = current_setting('app.current_clinic_id', true))
  WITH CHECK (clinic_id = current_setting('app.current_clinic_id', true));

-- Same ENABLE/FORCE/POLICY pattern for:
-- clinics (id = current_setting...), users, branches, services, working_hours,
-- Pre-tenant Telegram lookups use SECURITY DEFINER:
--   consume_tg_link_token(token_hash, tg_user_id, tg_chat_id)
--   resolve_doctor_by_tg_id(tg_user_id)
-- refresh_tokens, telegram_link_tokens, appointments, channel_accounts,
-- channel_identities, conversations, messages, drafts, import_rows,
-- outbox_events, ai_runs, audit_logs, clinic_style_profiles, instagram_connections,
-- doctor_bot_pending_actions, digest_deliveries.
-- Digest fan-out uses SECURITY DEFINER list_doctor_digest_targets()
-- which returns clinic/user/chat ids and digest flags only.
-- platform_admins: deny-all policy for shifo_app.
