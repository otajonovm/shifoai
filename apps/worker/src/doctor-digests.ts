import {
  digestClaimKey,
  doctorMiniAppKeyboard,
  doctorReportsKeyboard,
  formatEveningDigest,
  formatMorningDigest,
  sendDoctorTelegramMessage,
  shouldSendDigest,
  tashkentHmNow,
  tashkentYmdNow,
  webAppUrlFromEnv,
  type DigestType,
} from "@shifoai/ai";
import { isFeatureEnabled, withClinic, type PrismaClient } from "@shifoai/db";
import { featureTariffDefault, type ClinicPlan } from "@shifoai/schemas";

export interface DigestTarget {
  clinic_id: string;
  user_id: string;
  telegram_chat_id: bigint;
  notify_morning_digest: boolean;
  notify_evening_digest: boolean;
  morning_digest_time: string;
  evening_digest_time: string;
}

export interface DigestSendDeps {
  prisma: PrismaClient;
  token: string | null;
  webAppUrl?: string;
  now?: Date;
  fetchFn?: typeof fetch;
  send?: typeof sendDoctorTelegramMessage;
}

function tashkentDayBounds(ymd: string): { from: Date; to: Date } {
  return {
    from: new Date(`${ymd}T00:00:00+05:00`),
    to: new Date(`${ymd}T23:59:59.999+05:00`),
  };
}

function addDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${utc.getUTCFullYear()}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}`;
}

export async function claimDigestDelivery(
  prisma: PrismaClient,
  input: { clinicId: string; userId: string; digestType: DigestType; tashkentDate: string },
): Promise<boolean> {
  try {
    await withClinic(prisma, input.clinicId, (tx) =>
      tx.digestDelivery.create({
        data: {
          clinicId: input.clinicId,
          userId: input.userId,
          digestType: input.digestType,
          tashkentDate: input.tashkentDate,
          status: "queued",
        },
      }),
    );
    return true;
  } catch (error) {
    const code =
      error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";
    if (code === "P2002") return false;
    throw error;
  }
}

async function markDigestSent(
  prisma: PrismaClient,
  input: { clinicId: string; userId: string; digestType: DigestType; tashkentDate: string },
  status: "sent" | "failed" | "skipped",
): Promise<void> {
  await withClinic(prisma, input.clinicId, (tx) =>
    tx.digestDelivery.updateMany({
      where: {
        clinicId: input.clinicId,
        userId: input.userId,
        digestType: input.digestType,
        tashkentDate: input.tashkentDate,
      },
      data: {
        status,
        sentAt: status === "sent" ? new Date() : null,
      },
    }),
  );
}

export async function buildMorningDigestText(
  prisma: PrismaClient,
  clinicId: string,
  dateYmd: string,
): Promise<string> {
  const bounds = tashkentDayBounds(dateYmd);
  const rows = await withClinic(prisma, clinicId, (tx) =>
    tx.appointment.findMany({
      where: {
        clinicId,
        startsAt: { gte: bounds.from, lte: bounds.to },
        status: { not: "cancelled" },
      },
      include: {
        patient: { select: { fullName: true } },
        service: { select: { name: true } },
      },
      orderBy: { startsAt: "asc" },
    }),
  );
  return formatMorningDigest({
    dateYmd,
    appointments: rows.map((row) => ({
      startsAt: row.startsAt,
      patientName: row.patient.fullName,
      serviceName: row.service?.name ?? null,
    })),
  });
}

export async function buildEveningDigestText(
  prisma: PrismaClient,
  clinicId: string,
  dateYmd: string,
): Promise<string> {
  const bounds = tashkentDayBounds(dateYmd);
  const tomorrow = tashkentDayBounds(addDays(dateYmd, 1));
  const [todayRows, tomorrowCount, debtRows] = await withClinic(prisma, clinicId, async (tx) => {
    const today = await tx.appointment.findMany({
      where: { clinicId, startsAt: { gte: bounds.from, lte: bounds.to } },
    });
    const next = await tx.appointment.count({
      where: {
        clinicId,
        startsAt: { gte: tomorrow.from, lte: tomorrow.to },
        status: { not: "cancelled" },
      },
    });
    const debts = await tx.appointment.findMany({
      where: { clinicId, debtAmountUzs: { gt: 0 }, status: { not: "cancelled" } },
      select: { debtAmountUzs: true },
    });
    return [today, next, debts] as const;
  });
  return formatEveningDigest({
    dateYmd,
    completed: todayRows.filter((row) => row.status === "completed").length,
    noShow: todayRows.filter((row) => row.status === "no_show").length,
    cancelled: todayRows.filter((row) => row.status === "cancelled").length,
    paidUzs: todayRows.reduce((sum, row) => sum + row.paidAmountUzs, 0),
    debtUzs: debtRows.reduce((sum, row) => sum + row.debtAmountUzs, 0),
    tomorrowCount,
  });
}

export async function sendDigestForTarget(
  deps: DigestSendDeps,
  target: DigestTarget,
  digestType: DigestType,
): Promise<"sent" | "skipped" | "failed" | "duplicate"> {
  const now = deps.now ?? new Date();
  const dateYmd = tashkentYmdNow(now);
  const digestsOn = await isFeatureEnabled(deps.prisma, target.clinic_id, "daily_digests", (plan) =>
    featureTariffDefault("daily_digests", plan as ClinicPlan),
  );
  if (!digestsOn) return "skipped";
  const claimed = await claimDigestDelivery(deps.prisma, {
    clinicId: target.clinic_id,
    userId: target.user_id,
    digestType,
    tashkentDate: dateYmd,
  });
  if (!claimed) return "duplicate";

  const text =
    digestType === "morning"
      ? await buildMorningDigestText(deps.prisma, target.clinic_id, dateYmd)
      : await buildEveningDigestText(deps.prisma, target.clinic_id, dateYmd);
  const webAppUrl = deps.webAppUrl ?? webAppUrlFromEnv();
  const send = deps.send ?? sendDoctorTelegramMessage;
  const result = await send({
    token: deps.token,
    chatId: String(target.telegram_chat_id),
    text,
    replyMarkup:
      digestType === "morning"
        ? doctorMiniAppKeyboard(webAppUrl, "/")
        : doctorReportsKeyboard(webAppUrl),
    fetchFn: deps.fetchFn,
  });
  const status = result.status === "sent" ? "sent" : result.status === "skipped" ? "skipped" : "failed";
  await markDigestSent(
    deps.prisma,
    {
      clinicId: target.clinic_id,
      userId: target.user_id,
      digestType,
      tashkentDate: dateYmd,
    },
    status,
  );
  return status;
}

export async function runDueDigests(
  deps: DigestSendDeps & { targets: DigestTarget[] },
): Promise<{ sent: number; skipped: number; duplicate: number; failed: number }> {
  const now = deps.now ?? new Date();
  const nowHm = tashkentHmNow(now);
  const counts = { sent: 0, skipped: 0, duplicate: 0, failed: 0 };
  for (const target of deps.targets) {
    const jobs: DigestType[] = [];
    if (
      shouldSendDigest({
        digestType: "morning",
        enabled: target.notify_morning_digest,
        scheduledHm: target.morning_digest_time,
        nowHm,
      })
    ) {
      jobs.push("morning");
    }
    if (
      shouldSendDigest({
        digestType: "evening",
        enabled: target.notify_evening_digest,
        scheduledHm: target.evening_digest_time,
        nowHm,
      })
    ) {
      jobs.push("evening");
    }
    for (const digestType of jobs) {
      const result = await sendDigestForTarget(deps, target, digestType);
      counts[result] += 1;
    }
  }
  return counts;
}

export { digestClaimKey };
