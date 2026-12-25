import type { ReportsPeriod } from "@shifoai/schemas";

const TASHKENT_TZ = "Asia/Tashkent";

export function tashkentYmd(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TASHKENT_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function tashkentDateTime(dateYmd: string, hm: string): Date {
  return new Date(`${dateYmd}T${hm}:00+05:00`);
}

export function addCalendarDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${utc.getUTCFullYear()}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}`;
}

export function startOfWeekYmd(ymd: string): string {
  const date = new Date(`${ymd}T12:00:00+05:00`);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: TASHKENT_TZ,
    weekday: "short",
  }).format(date);
  const map: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  const offset = map[weekday] ?? 0;
  return addCalendarDays(ymd, -offset);
}

export function startOfMonthYmd(ymd: string): string {
  return `${ymd.slice(0, 8)}01`;
}

export function endOfMonthYmd(ymd: string): string {
  const [year, month] = ymd.split("-").map(Number);
  const last = new Date(Date.UTC(year ?? 1970, month ?? 1, 0));
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${last.getUTCFullYear()}-${pad(last.getUTCMonth() + 1)}-${pad(last.getUTCDate())}`;
}

export function eachYmd(from: string, to: string): string[] {
  const days: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    days.push(cursor);
    cursor = addCalendarDays(cursor, 1);
    if (days.length > 62) break;
  }
  return days;
}

export function resolveReportRange(input: {
  period?: ReportsPeriod;
  from?: string;
  to?: string;
  now?: Date;
}): { period: ReportsPeriod; from: string; to: string } {
  const today = tashkentYmd(input.now);
  if (input.from && input.to) {
    const from = input.from <= input.to ? input.from : input.to;
    const to = input.from <= input.to ? input.to : input.from;
    return { period: input.period ?? "today", from, to };
  }
  const period = input.period ?? "today";
  if (period === "week") {
    const from = startOfWeekYmd(today);
    return { period, from, to: addCalendarDays(from, 6) };
  }
  if (period === "month") {
    return { period, from: startOfMonthYmd(today), to: endOfMonthYmd(today) };
  }
  return { period: "today", from: today, to: today };
}

export function ymdFromDate(date: Date): string {
  return tashkentYmd(date);
}
