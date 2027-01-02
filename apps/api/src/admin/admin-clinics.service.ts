import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  createClinic,
  generateOneTimePassword,
  hashPassword,
  withClinic,
  type PrismaClient,
} from "@shifoai/db";
import { startOfClinicDayUtc } from "@shifoai/ai";
import {
  type AdminClinicDetail,
  type AdminClinicListQuery,
  type AdminClinicListResponse,
  type AdminClinicRow,
  type AdminClinicUpdateRequest,
  type AdminCreateClinicRequest,
  type AdminCreateClinicResponse,
  type AdminSupportRequest,
  type AdminSupportResponse,
  type ClinicPlan,
  type ClinicStatus,
  type FeatureKey,
} from "@shifoai/schemas";
import { PRISMA } from "../common/prisma.module.js";
import { clearLoginLockout } from "@shifoai/db";
import { FeaturesService } from "../features/features.service.js";

const PAGE_SIZE = 6;

function decimal(value: unknown): number {
  return Number(value ?? 0);
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 6);
  const slug = `${base || "klinika"}-${suffix}`;
  return slug.length >= 3 ? slug : `klinika-${suffix}`;
}

function trialDaysLeft(trialEndsAt: Date | null): number | null {
  if (!trialEndsAt) return null;
  const ms = trialEndsAt.getTime() - Date.now();
  return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}

function startOfMonthUtc(now = new Date()): Date {
  const day = startOfClinicDayUtc(now, "Asia/Tashkent");
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value ?? "1970");
  const month = Number(parts.find((p) => p.type === "month")?.value ?? "01");
  return new Date(Date.UTC(year, month - 1, 1, -5));
  void day;
}

@Injectable()
export class AdminClinicsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly features: FeaturesService,
  ) {}

  async list(query: AdminClinicListQuery): Promise<AdminClinicListResponse> {
    const ids = await this.clinicIds();
    const rows: AdminClinicRow[] = [];
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const dayStart = startOfClinicDayUtc();
    const monthStart = startOfMonthUtc();
    let todayCostUsd = 0;
    let monthCostUsd = 0;
    let todayLimitUsd = 0;
    let activeClinics = 0;
    let createdThisWeek = 0;
    let attentionCount = 0;

    for (const clinicId of ids) {
      const snapshot = await withClinic(this.prisma, clinicId, async (tx) => {
        const clinic = await tx.clinic.findUnique({
          where: { id: clinicId },
          select: {
            id: true,
            slug: true,
            name: true,
            doctorName: true,
            plan: true,
            status: true,
            trialEndsAt: true,
            aiEnabled: true,
            dailyAiUsdLimit: true,
            monthlyAiUsdLimit: true,
            createdAt: true,
            channelConnections: { select: { status: true, channel: true } },
            instagramConnection: { select: { status: true } },
          },
        });
        if (!clinic) return null;
        const [today, month] = await Promise.all([
          tx.aiRun.aggregate({
            where: { clinicId, createdAt: { gte: dayStart } },
            _sum: { estimatedCostUsd: true },
          }),
          tx.aiRun.aggregate({
            where: { clinicId, createdAt: { gte: monthStart } },
            _sum: { estimatedCostUsd: true },
          }),
        ]);
        return {
          clinic,
          todayCost: decimal(today._sum.estimatedCostUsd),
          monthCost: decimal(month._sum.estimatedCostUsd),
        };
      });
      if (!snapshot) continue;
      const { clinic, todayCost, monthCost } = snapshot;
      todayCostUsd += todayCost;
      monthCostUsd += monthCost;
      todayLimitUsd += decimal(clinic.dailyAiUsdLimit);
      if (clinic.status === "active" || clinic.status === "trial") activeClinics += 1;
      if (clinic.createdAt >= weekAgo) createdThisWeek += 1;
      const telegramConnected = clinic.channelConnections.some(
        (row) => row.channel === "telegram_business" && row.status === "active",
      );
      if (!clinic.aiEnabled || clinic.status === "suspended" || !telegramConnected) {
        attentionCount += 1;
      }
      rows.push({
        id: clinic.id,
        slug: clinic.slug,
        name: clinic.name,
        doctorName: clinic.doctorName,
        plan: clinic.plan as ClinicPlan,
        status: clinic.status as ClinicStatus,
        trialDaysLeft: clinic.plan === "trial" ? trialDaysLeft(clinic.trialEndsAt) : null,
        aiEnabled: clinic.aiEnabled,
        monthCostUsd: monthCost,
        monthLimitUsd: decimal(clinic.monthlyAiUsdLimit),
        telegramConnected,
        instagramConnected: clinic.instagramConnection?.status === "connected",
      });
    }

    const q = query.q?.trim().toLowerCase() ?? "";
    const filter = query.filter ?? "all";
    const featureMatches = new Map<string, boolean>();
    if (query.feature) {
      for (const row of rows) {
        featureMatches.set(row.id, await this.features.isEnabled(row.id, query.feature));
      }
    }
    const filtered = rows.filter((row) => {
      if (filter !== "all" && row.status !== filter) return false;
      if (query.feature) {
        const enabled = featureMatches.get(row.id) === true;
        if (query.featureEnabled === "false" ? enabled : !enabled) return false;
      }
      if (!q) return true;
      return row.name.toLowerCase().includes(q) || row.doctorName.toLowerCase().includes(q);
    });
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? PAGE_SIZE;
    const start = (page - 1) * pageSize;
    return {
      items: filtered.slice(start, start + pageSize),
      page,
      pageSize,
      total: filtered.length,
      kpis: {
        activeClinics,
        activeClinicsDeltaWeek: createdThisWeek,
        todayCostUsd,
        todayLimitPct: todayLimitUsd > 0 ? Math.round((todayCostUsd / todayLimitUsd) * 100) : 0,
        monthCostUsd,
        clinicCount: rows.length,
        attentionCount,
      },
    };
  }

  async create(
    adminId: string,
    input: AdminCreateClinicRequest,
  ): Promise<AdminCreateClinicResponse> {
    const login = input.login.trim();
    const isEmail = login.includes("@");
    const phone = isEmail ? undefined : login.replace(/\s+/g, "");
    const email = isEmail ? login.toLowerCase() : undefined;
    if (phone && !/^\+998\d{9}$/.test(phone) && !/^\+[1-9]\d{7,14}$/.test(phone)) {
      throw new BadRequestException("Telefon E.164 formatida bo'lishi kerak.");
    }
    const clinicName = input.clinicName?.trim() || input.doctorName.trim();
    const slug = slugify(clinicName);
    const passwordEnv = `ADMIN_CREATE_${Date.now()}`;
    const oneTimePassword = generateOneTimePassword();
    process.env[passwordEnv] = oneTimePassword;
    try {
      const created = await createClinic(this.prisma, {
        slug,
        name: clinicName,
        ownerName: input.doctorName.trim(),
        ...(email ? { ownerEmail: email } : {}),
        ...(phone ? { phone } : {}),
        passwordEnv,
        plan: input.plan,
        dailyAiUsdLimit: input.dailyAiUsdLimit,
        dailyAiRunLimit: input.dailyAiRunLimit,
        actor: { actorType: "super_admin", actorId: adminId },
      });
      return {
        clinicId: created.clinicId,
        slug: created.slug,
        login: created.ownerEmail ?? created.ownerPhone ?? login,
        oneTimePassword,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("already exists") || message.includes("Owner phone already exists")) {
        throw new ConflictException("Bu telefon, email yoki kabinet nomi allaqachon band.");
      }
      if (message.includes("slug") || message.includes("E.164") || message.includes("email")) {
        throw new BadRequestException("Kabinet ma'lumotlari noto'g'ri. Telefon yoki emailni tekshiring.");
      }
      throw error;
    } finally {
      delete process.env[passwordEnv];
    }
  }

  async get(clinicId: string): Promise<AdminClinicDetail> {
    const detail = await withClinic(this.prisma, clinicId, async (tx) => {
      const clinic = await tx.clinic.findUnique({
        where: { id: clinicId },
        select: {
          id: true,
          slug: true,
          name: true,
          doctorName: true,
          createdAt: true,
          plan: true,
          status: true,
          trialEndsAt: true,
          aiEnabled: true,
          dailyAiUsdLimit: true,
          monthlyAiUsdLimit: true,
          dailyAiRunLimit: true,
          dailyAiTokenLimit: true,
          featureFlags: true,
          channelConnections: { select: { status: true, channel: true } },
          instagramConnection: { select: { status: true } },
        },
      });
      if (!clinic) return null;
      const owner = await tx.user.findFirst({
        where: { clinicId, role: "OWNER" },
        select: { totpEnabled: true, isActive: true },
      });
      const dayStart = startOfClinicDayUtc();
      const monthStart = startOfMonthUtc();
      const [today, month] = await Promise.all([
        tx.aiRun.aggregate({
          where: { clinicId, createdAt: { gte: dayStart } },
          _sum: { estimatedCostUsd: true, totalTokens: true },
          _count: { _all: true },
        }),
        tx.aiRun.aggregate({
          where: { clinicId, createdAt: { gte: monthStart } },
          _sum: { estimatedCostUsd: true },
        }),
      ]);
      return { clinic, owner, today, month };
    });
    if (!detail) {
      throw new NotFoundException("Kabinet topilmadi");
    }
    const { clinic, owner, today, month } = detail;
    return {
      id: clinic.id,
      slug: clinic.slug,
      name: clinic.name,
      doctorName: clinic.doctorName,
      createdAt: clinic.createdAt.toISOString(),
      plan: clinic.plan as ClinicPlan,
      status: clinic.status as ClinicStatus,
      trialEndsAt: clinic.trialEndsAt?.toISOString() ?? null,
      aiEnabled: clinic.aiEnabled,
      dailyAiUsdLimit: decimal(clinic.dailyAiUsdLimit),
      monthlyAiUsdLimit: decimal(clinic.monthlyAiUsdLimit),
      dailyAiRunLimit: clinic.dailyAiRunLimit,
      dailyAiTokenLimit: clinic.dailyAiTokenLimit,
      todayCostUsd: decimal(today._sum.estimatedCostUsd),
      monthCostUsd: decimal(month._sum.estimatedCostUsd),
      todayTokens: today._sum.totalTokens ?? 0,
      todayRuns: today._count._all,
      telegramConnected: clinic.channelConnections.some(
        (row) => row.channel === "telegram_business" && row.status === "active",
      ),
      instagramConnected: clinic.instagramConnection?.status === "connected",
      ownerTotpEnabled: Boolean(owner?.totpEnabled),
      ownerActive: owner?.isActive ?? false,
      features: (await this.features.listForClinic(clinicId)).features,
    };
  }

  async update(
    adminId: string,
    clinicId: string,
    input: AdminClinicUpdateRequest,
  ): Promise<AdminClinicDetail> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: clinicId } });
      if (!clinic) {
        throw new NotFoundException("Kabinet topilmadi");
      }
      let trialEndsAt = clinic.trialEndsAt;
      if (input.trialEndsAt !== undefined) {
        trialEndsAt = input.trialEndsAt ? new Date(input.trialEndsAt) : null;
      }
      if (input.extendTrialDays) {
        const base = trialEndsAt && trialEndsAt.getTime() > Date.now() ? trialEndsAt : new Date();
        trialEndsAt = new Date(base.getTime() + input.extendTrialDays * 24 * 60 * 60 * 1000);
      }
      const nextStatus =
        input.status ??
        (input.plan && input.plan !== "trial" && clinic.status === "trial" ? "active" : clinic.status);
      await tx.clinic.update({
        where: { id: clinicId },
        data: {
          ...(input.plan ? { plan: input.plan } : {}),
          status: nextStatus,
          trialEndsAt,
          ...(input.aiEnabled !== undefined ? { aiEnabled: input.aiEnabled } : {}),
          ...(input.dailyAiUsdLimit !== undefined ? { dailyAiUsdLimit: input.dailyAiUsdLimit } : {}),
          ...(input.monthlyAiUsdLimit !== undefined
            ? { monthlyAiUsdLimit: input.monthlyAiUsdLimit }
            : {}),
          ...(input.dailyAiRunLimit !== undefined ? { dailyAiRunLimit: input.dailyAiRunLimit } : {}),
          ...(input.dailyAiTokenLimit !== undefined
            ? { dailyAiTokenLimit: input.dailyAiTokenLimit }
            : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "super_admin",
          actorId: adminId,
          action: "clinic.update",
          entityType: "clinic",
          entityId: clinicId,
          metadata: {
            plan: input.plan ?? clinic.plan,
            status: nextStatus,
            aiEnabled: input.aiEnabled ?? clinic.aiEnabled,
            reason: "admin_panel_update",
          },
        },
      });
    });
    return this.get(clinicId);
  }

  async support(
    adminId: string,
    clinicId: string,
    input: AdminSupportRequest,
  ): Promise<AdminSupportResponse> {
    if (input.reason.trim().length < 10) {
      throw new BadRequestException("Sabab kamida 10 ta belgidan iborat bo'lishi kerak.");
    }
    const owner = await withClinic(this.prisma, clinicId, async (tx) =>
      tx.user.findFirst({
        where: { clinicId, role: "OWNER" },
        select: { id: true, email: true, phoneE164: true },
      }),
    );
    if (!owner) {
      throw new NotFoundException("Kabinet egasi topilmadi");
    }

    let oneTimePassword: string | undefined;
    if (input.action === "reset_password") {
      oneTimePassword = generateOneTimePassword();
      const passwordHash = await hashPassword(oneTimePassword);
      await withClinic(this.prisma, clinicId, async (tx) => {
        await tx.user.update({ where: { id: owner.id }, data: { passwordHash } });
        await tx.refreshToken.updateMany({
          where: { userId: owner.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      });
    } else if (input.action === "unlock_account") {
      if (owner.email) {
        await clearLoginLockout(owner.email);
      }
      if (owner.phoneE164) {
        await clearLoginLockout(owner.phoneE164);
      }
      await withClinic(this.prisma, clinicId, async (tx) => {
        await tx.user.update({ where: { id: owner.id }, data: { isActive: true } });
      });
    } else if (input.action === "reset_2fa") {
      await withClinic(this.prisma, clinicId, async (tx) => {
        await tx.user.update({
          where: { id: owner.id },
          data: { totpEnabled: false, totpSecretEnc: null, recoveryCodeHashes: [] },
        });
      });
    } else if (input.action === "unlink_telegram") {
      await withClinic(this.prisma, clinicId, async (tx) => {
        await tx.user.update({
          where: { id: owner.id },
          data: { telegramUserId: null, telegramChatId: null },
        });
        await tx.clinic.update({
          where: { id: clinicId },
          data: { doctorTelegramChatId: null },
        });
      });
    }

    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "support",
          actorId: adminId,
          action: `support.${input.action}`,
          entityType: "clinic",
          entityId: clinicId,
          metadata: { reason: input.reason.trim(), doctorConsented: true },
        },
      });
    });

    return oneTimePassword ? { ok: true, oneTimePassword } : { ok: true };
  }

  async setFeature(
    adminId: string,
    clinicId: string,
    key: FeatureKey,
    enabled: boolean,
  ): Promise<AdminClinicDetail> {
    const change = await this.features.setOverride(clinicId, key, enabled, adminId);
    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "super_admin",
          actorId: adminId,
          action: "clinic.feature_override",
          entityType: "clinic_feature",
          entityId: key,
          metadata: { feature: key, previous: change.previous, next: change.next },
        },
      });
    });
    return this.get(clinicId);
  }

  async resetFeature(adminId: string, clinicId: string, key: FeatureKey): Promise<AdminClinicDetail> {
    const change = await this.features.resetOverride(clinicId, key);
    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "super_admin",
          actorId: adminId,
          action: "clinic.feature_reset",
          entityType: "clinic_feature",
          entityId: key,
          metadata: { feature: key, previous: change.previous, next: change.next },
        },
      });
    });
    return this.get(clinicId);
  }

  private async clinicIds(): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<Array<{ clinic_id: string }>>`
      SELECT clinic_id FROM list_clinic_ids()
    `;
    return rows.map((row) => row.clinic_id);
  }
}
