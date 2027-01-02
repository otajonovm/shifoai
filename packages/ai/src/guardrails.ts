export type AiGuardBlockReason =
  | "AI_DISABLED"
  | "DAILY_LIMIT"
  | "DAILY_USD_LIMIT"
  | "MONTHLY_USD_LIMIT"
  | "DAILY_TOKEN_LIMIT"
  | "CLINIC_SUSPENDED";

export type AiGuardDecision =
  | { allowed: true }
  | { allowed: false; reason: AiGuardBlockReason; errorCode: string };

/** Kill-switch + daily run cap before invoking an LLM. */
export function evaluateAiGuard(params: {
  aiEnabled: boolean;
  dailyAiRunLimit: number;
  todayRunCount: number;
  clinicSuspended?: boolean;
  dailyAiUsdLimit?: number;
  todayCostUsd?: number;
  monthlyAiUsdLimit?: number;
  monthCostUsd?: number;
  dailyAiTokenLimit?: number;
  todayTokens?: number;
}): AiGuardDecision {
  if (params.clinicSuspended) {
    return { allowed: false, reason: "CLINIC_SUSPENDED", errorCode: "CLINIC_SUSPENDED" };
  }
  if (!params.aiEnabled) {
    return { allowed: false, reason: "AI_DISABLED", errorCode: "AI_DISABLED" };
  }
  if (params.todayRunCount >= Math.max(0, params.dailyAiRunLimit)) {
    return { allowed: false, reason: "DAILY_LIMIT", errorCode: "DAILY_AI_RUN_LIMIT" };
  }
  if (
    params.dailyAiUsdLimit !== undefined &&
    params.todayCostUsd !== undefined &&
    params.todayCostUsd >= Math.max(0, params.dailyAiUsdLimit)
  ) {
    return { allowed: false, reason: "DAILY_USD_LIMIT", errorCode: "DAILY_AI_USD_LIMIT" };
  }
  if (
    params.monthlyAiUsdLimit !== undefined &&
    params.monthCostUsd !== undefined &&
    params.monthCostUsd >= Math.max(0, params.monthlyAiUsdLimit)
  ) {
    return { allowed: false, reason: "MONTHLY_USD_LIMIT", errorCode: "MONTHLY_AI_USD_LIMIT" };
  }
  if (
    params.dailyAiTokenLimit !== undefined &&
    params.todayTokens !== undefined &&
    params.todayTokens >= Math.max(0, params.dailyAiTokenLimit)
  ) {
    return { allowed: false, reason: "DAILY_TOKEN_LIMIT", errorCode: "DAILY_AI_TOKEN_LIMIT" };
  }
  return { allowed: true };
}

/** Start of calendar day in Asia/Tashkent as a UTC Date (for Prisma filters). */
export function startOfClinicDayUtc(now = new Date(), timeZone = "Asia/Tashkent"): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  // Noon UTC probe, then compute offset for that local calendar day.
  const probe = new Date(`${year}-${month}-${day}T12:00:00.000Z`);
  const localLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(probe);
  const [hh = "12", mm = "00", ss = "00"] = localLabel.split(":");
  const localMs =
    Number(hh) * 3_600_000 + Number(mm) * 60_000 + Number(ss) * 1_000;
  const utcMsAtLocalNoon = probe.getTime();
  const utcMsAtLocalMidnight = utcMsAtLocalNoon - localMs;
  return new Date(utcMsAtLocalMidnight);
}
