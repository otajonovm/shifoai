import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { z } from "zod";
import { parsePilotClinicFile, type PilotClinicRow } from "./batch.js";
import { Prisma } from "../generated/prisma/client.js";
import { createPrismaClient, type PrismaClient } from "../client.js";
import { withClinic } from "../tenant.js";
import { clearLoginLockout } from "./lockout.js";
import { hashPassword, resolvePassword } from "./password.js";

/** Pilot slug: lowercase, digits, hyphens; 3–64 chars. */
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$/;
const PHONE_RE = /^\+[1-9]\d{7,14}$/;

const slugSchema = z
  .string()
  .min(3)
  .max(64)
  .regex(SLUG_RE, "slug must be lowercase letters, digits, and hyphens");

const emailSchema = z.string().email().transform((v) => v.trim().toLowerCase());

const DEFAULT_SERVICES = [
  { name: "Konsultatsiya", durationMinutes: 20, priceUzs: 100_000, sortOrder: 1 },
  { name: "Plomba", durationMinutes: 45, priceUzs: 250_000, sortOrder: 2 },
  { name: "Tish tozalash", durationMinutes: 30, priceUzs: 180_000, sortOrder: 3 },
  { name: "Implant konsultatsiya", durationMinutes: 30, priceUzs: 150_000, sortOrder: 4 },
] as const;

type BreakRange = { start: string; end: string };

const DEFAULT_WORKING_HOURS: Array<{
  weekday: number;
  isOpen: boolean;
  startTime: string | null;
  endTime: string | null;
  breaks: BreakRange[];
}> = [
  { weekday: 1, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 2, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 3, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 4, isOpen: true, startTime: "09:00", endTime: "18:00", breaks: [{ start: "13:00", end: "14:00" }] },
  {
    weekday: 5,
    isOpen: true,
    startTime: "09:00",
    endTime: "18:00",
    breaks: [{ start: "12:30", end: "14:30" }],
  },
  { weekday: 6, isOpen: true, startTime: "09:00", endTime: "15:00", breaks: [{ start: "13:00", end: "14:00" }] },
  { weekday: 7, isOpen: false, startTime: null, endTime: null, breaks: [] },
];

/** Sensitive keys that must never appear in CLI stdout (O'RQ-1125). */
const PII_PATTERNS = [
  /phone/i,
  /fullName/i,
  /full_name/i,
  /patient/i,
  /message/i,
  /note/i,
  /password(?!Hash)/i,
];

export function assertNoPatientPii(output: string): void {
  for (const pattern of PII_PATTERNS) {
    if (pattern.test(output) && /patient|message body|medicalNotes/i.test(output)) {
      throw new Error("Refusing to print patient PII or chat content");
    }
  }
}

export function createAdminPrisma(): PrismaClient {
  const databaseUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
  if (!databaseUrl) {
    throw new Error("DIRECT_URL or DATABASE_URL is required for admin CLI");
  }
  return createPrismaClient(databaseUrl);
}

function clinicIdFromSlug(slug: string): string {
  // Deterministic 12-char id prefix + slug hash → stable, assertClinicId-safe.
  const digest = createHash("sha256").update(`clinic:${slug}`).digest("hex").slice(0, 8);
  const id = `c${digest}${slug}`.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 64);
  if (id.length < 8) {
    return `clinic${randomBytes(4).toString("hex")}`;
  }
  return id;
}

async function writeCliAudit(
  prisma: PrismaClient,
  input: {
    clinicId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Prisma.InputJsonObject;
  },
): Promise<void> {
  const data = {
    clinicId: input.clinicId,
    actorType: "cli_admin" as const,
    actorId: "CLI_ADMIN",
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    metadata: input.metadata ?? {},
  };

  if (input.clinicId) {
    await withClinic(prisma, input.clinicId, async (tx) => {
      await tx.auditLog.create({ data });
    });
  } else {
    await prisma.auditLog.create({ data });
  }
}

export type AdminActor = {
  actorType: "cli_admin" | "support" | "super_admin";
  actorId: string;
};

export type CreateClinicInput = {
  slug: string;
  name: string;
  ownerEmail?: string;
  ownerName?: string;
  phone?: string;
  passwordEnv?: string;
  plan?: "trial" | "start" | "pro";
  dailyAiUsdLimit?: number;
  dailyAiRunLimit?: number;
  actor?: AdminActor;
};

async function slugTaken(prisma: PrismaClient, slug: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<Array<{ taken: boolean }>>`
    SELECT admin_clinic_slug_taken(${slug}) AS taken
  `;
  return Boolean(rows[0]?.taken);
}

async function ownerLoginTaken(prisma: PrismaClient, login: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<Array<{ taken: boolean }>>`
    SELECT admin_owner_login_taken(${login}) AS taken
  `;
  return Boolean(rows[0]?.taken);
}

export async function createClinic(
  prisma: PrismaClient,
  input: CreateClinicInput,
): Promise<{
  clinicId: string;
  slug: string;
  ownerEmail: string | null;
  ownerPhone: string | null;
  oneTimePassword?: string;
  lines: string[];
}> {
  const slug = slugSchema.parse(input.slug.trim().toLowerCase());
  const name = z.string().min(2).max(120).parse(input.name.trim());
  const ownerEmail = input.ownerEmail?.trim()
    ? emailSchema.parse(input.ownerEmail)
    : null;
  const ownerName = (input.ownerName?.trim() || name).slice(0, 120);
  const phone = input.phone?.trim() || null;
  if (!ownerEmail && !phone) {
    throw new Error("Owner email or phone is required");
  }
  if (phone && !PHONE_RE.test(phone)) {
    throw new Error("Invalid --phone: expected E.164 like +998901234567");
  }

  if (await slugTaken(prisma, slug)) {
    throw new Error(`Clinic slug already exists: ${slug}`);
  }

  if (ownerEmail && (await ownerLoginTaken(prisma, ownerEmail))) {
    throw new Error(`Owner email already exists: ${ownerEmail}`);
  }
  if (phone && (await ownerLoginTaken(prisma, phone))) {
    throw new Error(`Owner phone already exists`);
  }

  const { password, generated } = resolvePassword(input.passwordEnv);
  const passwordHash = await hashPassword(password);
  const clinicId = clinicIdFromSlug(slug);
  const actor = input.actor ?? { actorType: "cli_admin" as const, actorId: "CLI_ADMIN" };
  const plan = input.plan ?? "trial";
  const dailyAiUsdLimit = input.dailyAiUsdLimit ?? 5;
  const dailyAiRunLimit = input.dailyAiRunLimit ?? 500;
  const trialEndsAt =
    plan === "trial" ? new Date(Date.now() + 14 * 24 * 60 * 60 * 1000) : null;
  const status = plan === "trial" ? "trial" : "active";

  await withClinic(prisma, clinicId, async (tx) => {
    await tx.clinic.create({
      data: {
        id: clinicId,
        slug,
        name,
        doctorName: ownerName,
        phoneE164: phone ?? null,
        timezone: "Asia/Tashkent",
        slotBufferMinutes: 5,
        aiEnabled: true,
        dailyAiRunLimit,
        dailyAiUsdLimit,
        plan,
        status,
        trialEndsAt,
        notifyOnBooking: true,
        notifyOnHandoff: true,
        notifyOnEmergency: true,
      },
    });

    await tx.user.create({
      data: {
        clinicId,
        role: "OWNER",
        fullName: ownerName,
        email: ownerEmail,
        phoneE164: phone,
        passwordHash,
        isActive: true,
      },
    });

    for (const service of DEFAULT_SERVICES) {
      await tx.service.create({
        data: {
          clinicId,
          name: service.name,
          durationMinutes: service.durationMinutes,
          priceUzs: service.priceUzs,
          isActive: true,
          sortOrder: service.sortOrder,
        },
      });
    }

    for (const hours of DEFAULT_WORKING_HOURS) {
      await tx.workingHours.create({
        data: {
          clinicId,
          weekday: hours.weekday,
          isOpen: hours.isOpen,
          startTime: hours.startTime,
          endTime: hours.endTime,
          breaks: hours.breaks,
        },
      });
    }

    await tx.auditLog.create({
      data: {
        clinicId,
        actorType: actor.actorType,
        actorId: actor.actorId,
        action: "clinic.create",
        entityType: "clinic",
        entityId: clinicId,
        metadata: {
          slug,
          name,
          ownerEmail,
          ownerPhoneSet: Boolean(phone),
          aiEnabled: true,
          dailyAiRunLimit,
          dailyAiUsdLimit,
          plan,
          timezone: "Asia/Tashkent",
        },
      },
    });
  });

  const lines = [
    `Created clinic slug=${slug} id=${clinicId}`,
    ownerEmail ? `Owner email=${ownerEmail}` : `Owner phone=${phone}`,
    `AI enabled=true dailyAiRunLimit=${dailyAiRunLimit} timezone=Asia/Tashkent`,
  ];
  if (generated) {
    lines.push(
      "WARNING: One-time owner password (change after first login):",
      password,
    );
  } else {
    lines.push("Owner password taken from environment variable (not printed).");
  }

  return {
    clinicId,
    slug,
    ownerEmail,
    ownerPhone: phone,
    oneTimePassword: generated ? password : undefined,
    lines,
  };
}

export async function createClinicsFromFile(
  prisma: PrismaClient,
  input: { file: string; out: string },
): Promise<string[]> {
  const rows = parsePilotClinicFile(input.file);
  const created: Array<{ slug: string; login: string; password: string }> = [];
  const lines: string[] = [];

  for (const row of rows) {
    const result = await createClinic(prisma, clinicInputFromPilotRow(row));
    const login = result.ownerEmail ?? result.ownerPhone ?? "";
    if (!result.oneTimePassword) {
      throw new Error("Batch onboarding requires generated temporary passwords");
    }
    created.push({ slug: result.slug, login, password: result.oneTimePassword });
    lines.push(`Created clinic slug=${result.slug} login=${login}`);
  }

  const csvCell = (value: string): string =>
    /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  const fileBody = [
    "slug,login,temporaryPassword",
    ...created.map((row) => `${csvCell(row.slug)},${csvCell(row.login)},${csvCell(row.password)}`),
    "",
  ].join("\n");
  writeFileSync(input.out, fileBody, { encoding: "utf8", mode: 0o600 });
  lines.push(`Wrote temporary passwords to ${input.out} (not printed).`);
  lines.push(`Created ${created.length} clinic(s).`);
  return lines;
}

function clinicInputFromPilotRow(row: PilotClinicRow): CreateClinicInput {
  return {
    slug: row.slug,
    name: row.name,
    ownerName: row.doctorName,
    ...(row.email ? { ownerEmail: row.email } : {}),
    ...(row.phone ? { phone: row.phone } : {}),
  };
}

function startOfTodayUtcInTz(timeZone: string): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === "year")?.value ?? "1970");
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "01");
  const day = Number(parts.find((p) => p.type === "day")?.value ?? "01");
  // Asia/Tashkent is UTC+5 with no DST.
  const offsetHours = timeZone === "Asia/Tashkent" ? 5 : 0;
  return new Date(Date.UTC(year, month - 1, day, -offsetHours));
}

export async function listClinics(prisma: PrismaClient): Promise<string[]> {
  const clinics = await prisma.clinic.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      aiEnabled: true,
      dailyAiRunLimit: true,
      timezone: true,
      createdAt: true,
    },
  });

  const header = [
    "slug",
    "name",
    "aiEnabled",
    "dailyAiRunLimit",
    "todayAiRuns",
    "todayCostUsd",
    "createdAt",
  ];
  const rows: string[][] = [header];

  for (const clinic of clinics) {
    const since = startOfTodayUtcInTz(clinic.timezone);
    const stats = await withClinic(prisma, clinic.id, async (tx) =>
      tx.aiRun.aggregate({
        where: { createdAt: { gte: since } },
        _count: { _all: true },
        _sum: { estimatedCostUsd: true },
      }),
    );

    rows.push([
      clinic.slug,
      clinic.name,
      String(clinic.aiEnabled),
      String(clinic.dailyAiRunLimit),
      String(stats._count._all),
      Number(stats._sum.estimatedCostUsd ?? 0).toFixed(4),
      clinic.createdAt.toISOString(),
    ]);
  }

  const widths = header.map((_, col) =>
    Math.max(...rows.map((row) => (row[col] ?? "").length)),
  );
  return rows.map((row) =>
    row.map((cell, i) => (cell ?? "").padEnd(widths[i] ?? 0)).join("  "),
  );
}

export async function toggleAi(
  prisma: PrismaClient,
  slugRaw: string,
  enabled: boolean,
): Promise<string[]> {
  const slug = slugSchema.parse(slugRaw.trim().toLowerCase());
  const clinic = await prisma.clinic.findUnique({ where: { slug } });
  if (!clinic) {
    throw new Error(`Clinic not found: ${slug}`);
  }

  await withClinic(prisma, clinic.id, async (tx) => {
    await tx.clinic.update({
      where: { id: clinic.id },
      data: { aiEnabled: enabled },
    });
    await tx.auditLog.create({
      data: {
        clinicId: clinic.id,
        actorType: "cli_admin",
        actorId: "CLI_ADMIN",
        action: "clinic.toggle_ai",
        entityType: "clinic",
        entityId: clinic.id,
        metadata: { slug, aiEnabled: enabled, previous: clinic.aiEnabled },
      },
    });
  });

  return [`Updated ${slug}: aiEnabled=${enabled}`];
}

export async function setLimits(
  prisma: PrismaClient,
  slugRaw: string,
  dailyAiLimit: number,
): Promise<string[]> {
  const slug = slugSchema.parse(slugRaw.trim().toLowerCase());
  if (!Number.isInteger(dailyAiLimit) || dailyAiLimit < 0) {
    throw new Error("daily-ai-limit must be a non-negative integer");
  }
  const clinic = await prisma.clinic.findUnique({ where: { slug } });
  if (!clinic) {
    throw new Error(`Clinic not found: ${slug}`);
  }

  await withClinic(prisma, clinic.id, async (tx) => {
    await tx.clinic.update({
      where: { id: clinic.id },
      data: { dailyAiRunLimit: dailyAiLimit },
    });
    await tx.auditLog.create({
      data: {
        clinicId: clinic.id,
        actorType: "cli_admin",
        actorId: "CLI_ADMIN",
        action: "clinic.set_limits",
        entityType: "clinic",
        entityId: clinic.id,
        metadata: {
          slug,
          dailyAiRunLimit: dailyAiLimit,
          previous: clinic.dailyAiRunLimit,
        },
      },
    });
  });

  return [`Updated ${slug}: dailyAiRunLimit=${dailyAiLimit}`];
}

export async function unlockUser(
  prisma: PrismaClient,
  emailRaw: string,
): Promise<string[]> {
  const email = emailSchema.parse(emailRaw);
  const user = await prisma.user.findFirst({
    where: { email },
    select: {
      id: true,
      email: true,
      clinicId: true,
      isActive: true,
      clinic: { select: { slug: true } },
    },
  });
  if (!user || !user.email) {
    throw new Error(`User not found: ${email}`);
  }

  const cleared = await clearLoginLockout(user.email);
  await writeCliAudit(prisma, {
    clinicId: user.clinicId,
    action: "user.unlock",
    entityType: "user",
    entityId: user.id,
    metadata: {
      email: user.email,
      clinicSlug: user.clinic.slug,
      lockoutCleared: cleared,
      isActive: user.isActive,
    },
  });

  return [
    `Unlocked user email=${user.email} clinic=${user.clinic.slug} lockoutCleared=${cleared}`,
  ];
}

export type LinkTelegramInput = {
  slug: string;
  doctorChatId?: string;
  businessConnectionId?: string;
  botUsername?: string;
};

export async function linkTelegram(
  prisma: PrismaClient,
  input: LinkTelegramInput,
): Promise<string[]> {
  const slug = slugSchema.parse(input.slug.trim().toLowerCase());
  if (!input.doctorChatId && !input.businessConnectionId && !input.botUsername) {
    throw new Error(
      "Provide at least one of --doctor-chat-id, --business-connection-id, --bot-username",
    );
  }

  const clinic = await prisma.clinic.findUnique({ where: { slug } });
  if (!clinic) {
    throw new Error(`Clinic not found: ${slug}`);
  }

  await withClinic(prisma, clinic.id, async (tx) => {
    if (input.doctorChatId) {
      await tx.clinic.update({
        where: { id: clinic.id },
        data: { doctorTelegramChatId: input.doctorChatId },
      });
    }

    if (input.businessConnectionId || input.botUsername) {
      const existing = await tx.channelConnection.findFirst({
        where: {
          clinicId: clinic.id,
          channel: "telegram_business",
          ...(input.businessConnectionId
            ? { businessConnectionId: input.businessConnectionId }
            : {}),
        },
      });

      if (existing) {
        await tx.channelConnection.update({
          where: { id: existing.id },
          data: {
            ...(input.businessConnectionId
              ? { businessConnectionId: input.businessConnectionId }
              : {}),
            ...(input.botUsername ? { botUsername: input.botUsername } : {}),
            status: "active",
          },
        });
      } else {
        await tx.channelConnection.create({
          data: {
            clinicId: clinic.id,
            channel: "telegram_business",
            businessConnectionId: input.businessConnectionId ?? `pending_${slug}`,
            botUsername: input.botUsername ?? null,
            status: "active",
          },
        });
      }
    }

    await tx.auditLog.create({
      data: {
        clinicId: clinic.id,
        actorType: "cli_admin",
        actorId: "CLI_ADMIN",
        action: "clinic.link_telegram",
        entityType: "clinic",
        entityId: clinic.id,
        metadata: {
          slug,
          doctorChatIdSet: Boolean(input.doctorChatId),
          businessConnectionIdSet: Boolean(input.businessConnectionId),
          botUsernameSet: Boolean(input.botUsername),
        },
      },
    });
  });

  return [
    `Linked Telegram for ${slug}: doctorChatId=${Boolean(input.doctorChatId)} businessConnection=${Boolean(input.businessConnectionId)} botUsername=${Boolean(input.botUsername)}`,
  ];
}

export async function createSuperAdmin(
  prisma: PrismaClient,
  input: { email: string; passwordEnv: string; fullName?: string },
): Promise<string[]> {
  const email = emailSchema.parse(input.email);
  const fullName = (input.fullName?.trim() || "Super Admin").slice(0, 120);
  const password = process.env[input.passwordEnv];
  if (!password || password.length < 8) {
    throw new Error(
      `Environment variable ${input.passwordEnv} is missing or shorter than 8 characters.`,
    );
  }

  const existing = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM admin_lookup_by_email(${email})
  `;
  if (existing[0]) {
    throw new Error(`Super admin already exists: ${email}`);
  }

  const passwordHash = await hashPassword(password);
  await prisma.platformAdmin.create({
    data: {
      email,
      fullName,
      passwordHash,
      totpSecretEnc: null,
      totpEnabled: false,
    },
  });

  return [
    `Created super admin email=${email}`,
    "TOTP enrollment happens on first /admin login. Password was read from the environment and not printed.",
  ];
}
