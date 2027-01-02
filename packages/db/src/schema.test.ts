import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readPackageFile(relativePath: string): string {
  return readFileSync(path.join(packageRoot, relativePath), "utf8");
}

function modelBlock(source: string, name: string): string {
  const marker = `model ${name} {`;
  const start = source.indexOf(marker);
  if (start < 0) {
    throw new Error(`Missing model ${name}`);
  }
  const rest = source.slice(start + marker.length);
  const nextModel = rest.indexOf("\nmodel ");
  return nextModel < 0 ? rest : rest.slice(0, nextModel);
}

const schema = readPackageFile("prisma/schema.prisma");

it("keeps clinic users separate from platform admins", () => {
  const user = modelBlock(schema, "User");
  const admin = modelBlock(schema, "PlatformAdmin");
  const roles = schema.match(/enum ClinicRole \{([^}]*)\}/)?.[1] ?? "";

  expect(user).toMatch(/clinicId\s+String\s+@map\("clinic_id"\)/);
  expect(user).toMatch(/googleSub\s+String\?\s+@unique\s+@map\("google_sub"\)/);
  expect(schema).toContain('@@map("telegram_web_login_tokens")');
  expect(user).not.toMatch(/clinicId\s+String\?/);
  expect(admin).not.toMatch(/clinicId/);
  expect(admin).toMatch(/totpSecretEnc\s+String\?\s+@map\("totp_secret_enc"\)/);
  expect(admin).toMatch(/totpEnabled\s+Boolean/);
  expect(admin).toMatch(/recoveryCodeHashes\s+String\[\]/);
  expect(schema).toContain('@@map("platform_admins")');
  expect(roles).toContain("OWNER");
  expect(roles).not.toContain("SUPER_ADMIN");
});

it("indexes patient phones without a unique constraint", () => {
  const patient = modelBlock(schema, "Patient");
  expect(patient).toMatch(/phoneE164\s+String\?/);
  expect(patient).toMatch(/@@index\(\[clinicId, phoneE164\]\)/);
  expect(patient).not.toMatch(/@@unique\(\[clinicId, phoneE164\]\)/);
  expect(patient).toMatch(/mergedIntoId\s+String\?/);
  expect(patient).toMatch(/mergedAt\s+DateTime\?/);
});

it("stores clinic AI controls, settings fields, and append-only audit rows", () => {
  const clinic = modelBlock(schema, "Clinic");
  const service = modelBlock(schema, "Service");
  const hours = modelBlock(schema, "WorkingHours");
  const audit = modelBlock(schema, "AuditLog");
  expect(clinic).toMatch(/doctorName\s+String/);
  expect(clinic).toMatch(/slug\s+String\s+@unique/);
  expect(clinic).toMatch(/slotBufferMinutes\s+Int/);
  expect(clinic).toMatch(/timezone\s+String\s+@default\("Asia\/Tashkent"\)/);
  expect(clinic).toMatch(/aiEnabled\s+Boolean\s+@default\(true\)/);
  expect(clinic).toMatch(/dailyAiLimitUzs\s+Int\?/);
  expect(clinic).toMatch(/featureFlags\s+Json/);
  expect(clinic).toMatch(/plan\s+ClinicPlan/);
  expect(clinic).toMatch(/dailyAiUsdLimit\s+Decimal/);
  expect(schema).toContain('@@map("system_events")');
  expect(schema).toContain('@@map("admin_refresh_tokens")');
  expect(schema).toContain('@@map("clinic_features")');
  expect(modelBlock(schema, "ClinicFeature")).toMatch(/featureKey\s+String/);
  expect(service).toMatch(/durationMinutes\s+Int/);
  expect(service).toMatch(/priceUzs\s+Int/);
  expect(schema).toContain('@@map("services")');
  expect(hours).toMatch(/weekday\s+Int/);
  expect(hours).toMatch(/breaks\s+Json/);
  expect(schema).toContain('@@map("working_hours")');
  expect(audit).toMatch(/actorType\s+AuditActorType/);
  expect(audit).not.toMatch(/updatedAt/);
  expect(schema).toMatch(
    /enum AuditActorType \{[^}]*doctor[^}]*ai[^}]*system[^}]*support[^}]*cli_admin[^}]*super_admin/,
  );
});

it("documents RLS and the shifo_admin role", () => {
  const rls = readPackageFile("prisma/sql/tenant_rls.sql");
  const adminSql = readPackageFile("prisma/sql/admin_role.sql");
  expect(rls).toContain("set_config('app.current_clinic_id'");
  expect(adminSql).toContain("NOBYPASSRLS");
  expect(adminSql).toContain("SECURITY DEFINER");
  for (const table of [
    "patients",
    "conversations",
    "messages",
    "appointments",
    "drafts",
    "import_rows",
  ]) {
    expect(adminSql).toContain(table);
    expect(schema).toContain(`@@map("${table}")`);
  }
  expect(schema).toContain('@@map("channel_connections")');
  expect(schema).toContain('@@map("clinic_style_profiles")');
  expect(schema).toContain('@@map("instagram_connections")');
  expect(schema).toContain('@@map("doctor_bot_pending_actions")');
  expect(schema).toContain('@@map("digest_deliveries")');
  expect(modelBlock(schema, "Appointment")).toMatch(/paidAmountUzs\s+Int/);
  expect(modelBlock(schema, "Appointment")).toMatch(/debtAmountUzs\s+Int/);
  expect(modelBlock(schema, "Appointment")).toMatch(/clinicalNote\s+String\?/);
  expect(modelBlock(schema, "Clinic")).toMatch(/notifyMorningDigest\s+Boolean/);
  expect(modelBlock(schema, "DigestDelivery")).toMatch(
    /@@unique\(\[clinicId, userId, digestType, tashkentDate\]\)/,
  );
  const checkoutMigration = readPackageFile(
    "prisma/migrations/20261225120000_checkout_reports_digests/migration.sql",
  );
  expect(checkoutMigration).toContain("paid_amount_uzs");
  expect(checkoutMigration).toContain("digest_deliveries");
  expect(checkoutMigration).toContain("list_doctor_digest_targets");
  expect(checkoutMigration).toContain("FORCE ROW LEVEL SECURITY");
  expect(checkoutMigration).toContain(
    "GRANT EXECUTE ON FUNCTION list_doctor_digest_targets() TO shifo_app",
  );
  expect(checkoutMigration).not.toContain("BYPASSRLS");
  expect(adminSql).toContain("digest_deliveries");
  expect(modelBlock(schema, "DoctorBotPendingAction")).toMatch(/telegramUserId\s+BigInt/);
  expect(modelBlock(schema, "DoctorBotPendingAction")).toMatch(/expiresAt\s+DateTime/);
  expect(modelBlock(schema, "DoctorBotPendingAction")).toMatch(/consumedAt\s+DateTime\?/);
  const pendingMigration = readPackageFile(
    "prisma/migrations/20261225100000_doctor_bot_pending_actions/migration.sql",
  );
  expect(pendingMigration).toContain("doctor_bot_pending_actions");
  expect(pendingMigration).toContain("FORCE ROW LEVEL SECURITY");
  expect(pendingMigration).toContain("doctor_bot_pending_actions_tenant_isolation");
  expect(pendingMigration).toContain(
    "GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE doctor_bot_pending_actions TO shifo_app",
  );
  expect(pendingMigration).not.toContain("BYPASSRLS");
  expect(adminSql).toContain("doctor_bot_pending_actions");
  expect(modelBlock(schema, "InstagramConnection")).toMatch(/accessTokenEnc\s+String\?/);
  expect(modelBlock(schema, "InstagramConnection")).toMatch(/igAccountId\s+String/);
  const instagramMigration = readPackageFile(
    "prisma/migrations/20251222140000_instagram_connections/migration.sql",
  );
  expect(instagramMigration).toContain("instagram_connections");
  expect(instagramMigration).toContain("FORCE ROW LEVEL SECURITY");
  expect(instagramMigration).toContain("instagram_lookup_account");
  expect(instagramMigration).toContain(
    "GRANT EXECUTE ON FUNCTION instagram_lookup_account(text) TO shifo_app",
  );
  expect(instagramMigration).not.toContain("BYPASSRLS");
  const pollTargets = readPackageFile(
    "prisma/migrations/20261223130000_instagram_poll_targets/migration.sql",
  );
  expect(pollTargets).toContain("instagram_list_poll_targets");
  expect(pollTargets).toContain("SECURITY DEFINER");
  expect(pollTargets).toContain("GRANT EXECUTE ON FUNCTION instagram_list_poll_targets() TO shifo_app");
  expect(pollTargets).toContain("c.access_token_enc IS NOT NULL");
  expect(pollTargets).not.toContain("BYPASSRLS");
  expect(pollTargets).not.toContain("SELECT c.access_token_enc");
  expect(modelBlock(schema, "ClinicStyleProfile")).toMatch(/profileJson\s+Json/);
  expect(modelBlock(schema, "ClinicStyleProfile")).toMatch(/enabled\s+Boolean/);
  const styleMigration = readPackageFile(
    "prisma/migrations/20251222120000_clinic_style_profiles/migration.sql",
  );
  expect(styleMigration).toContain("clinic_style_profiles");
  expect(styleMigration).toContain("FORCE ROW LEVEL SECURITY");
  expect(styleMigration).toContain("clinic_style_profiles_tenant_isolation");
  const lookup = readPackageFile(
    "prisma/migrations/20251218100000_telegram_connect_lookup/migration.sql",
  );
  expect(lookup).toContain("SECURITY DEFINER");
  expect(lookup).toContain("telegram_lookup_connect_token");
  expect(lookup).toContain(
    "GRANT EXECUTE ON FUNCTION telegram_lookup_connect_token(text) TO shifo_app",
  );
  expect(lookup).not.toContain("BYPASSRLS");
  const doctorBotMigration = readPackageFile(
    "prisma/migrations/20261223150000_doctor_bot_miniapp/migration.sql",
  );
  expect(doctorBotMigration).toContain("CREATE OR REPLACE FUNCTION consume_tg_link_token");
  const consumeFix = readPackageFile(
    "prisma/migrations/20261223160000_fix_consume_tg_link_token/migration.sql",
  );
  expect(consumeFix).toContain("CREATE OR REPLACE FUNCTION consume_tg_link_token");
  expect(consumeFix).toContain("telegram_link_tokens AS t");
  expect(consumeFix).toContain("users AS u");
  expect(consumeFix).toContain("clinics AS c");
  expect(consumeFix).toContain("AND u.clinic_id = v_token.clinic_id");
  expect(consumeFix).not.toMatch(/AND clinic_id = v_token\.clinic_id/);
  expect(consumeFix).toContain(
    "REVOKE ALL ON FUNCTION consume_tg_link_token(text, bigint, bigint) FROM PUBLIC",
  );
  expect(consumeFix).toContain(
    "GRANT EXECUTE ON FUNCTION consume_tg_link_token(text, bigint, bigint) TO shifo_app",
  );
  expect(consumeFix).not.toContain("BYPASSRLS");
  const recallGuards = readPackageFile(
    "prisma/migrations/20261229120000_recall_delivery_guards/migration.sql",
  );
  expect(recallGuards).toContain("list_clinic_ids");
  expect(recallGuards).toContain("SECURITY DEFINER");
  expect(recallGuards).toContain("GRANT EXECUTE ON FUNCTION list_clinic_ids() TO shifo_app");
  expect(recallGuards).toContain("COALESCE(\"service_id\", '')");
  expect(recallGuards).not.toContain("BYPASSRLS");
  expect(adminSql).toContain("recall_tasks");
  expect(adminSql).toContain("voice_action_history");
  expect(modelBlock(schema, "Conversation")).toMatch(/status\s+ConversationStatus/);
  expect(modelBlock(schema, "Message")).toMatch(/senderType\s+MessageSenderType/);
});
