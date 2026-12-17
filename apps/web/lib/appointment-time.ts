const TASHKENT = "Asia/Tashkent";

const WEEKDAYS_SHORT = ["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"] as const;
const MONTHS_SHORT = [
  "yan",
  "fev",
  "mar",
  "apr",
  "may",
  "iyn",
  "iyl",
  "avg",
  "sen",
  "okt",
  "noy",
  "dek",
] as const;

export function tashkentYmd(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TASHKENT,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatTashkentTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TASHKENT,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

export function formatTashkentDayLabel(ymd: string): string {
  const date = new Date(`${ymd}T12:00:00+05:00`);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: TASHKENT,
    weekday: "short",
  }).format(date);
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const day = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: TASHKENT, day: "numeric" }).format(date),
  );
  return `${WEEKDAYS_SHORT[map[weekday] ?? 1]} ${day}`;
}

export function formatWeekRangeLabel(startYmd: string, endYmd: string): string {
  const start = new Date(`${startYmd}T12:00:00+05:00`);
  const end = new Date(`${endYmd}T12:00:00+05:00`);
  const startDay = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: TASHKENT, day: "numeric" }).format(start),
  );
  const endDay = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: TASHKENT, day: "numeric" }).format(end),
  );
  const monthIndex =
    Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: TASHKENT, month: "numeric" }).format(end),
    ) - 1;
  const year = new Intl.DateTimeFormat("en-GB", {
    timeZone: TASHKENT,
    year: "numeric",
  }).format(end);
  return `${startDay}–${endDay} ${MONTHS_SHORT[monthIndex] ?? "yan"} ${year}`;
}

/** Monday YMD of the week containing `ymd` in Asia/Tashkent. */
export function startOfWeekYmd(ymd: string): string {
  const date = new Date(`${ymd}T12:00:00+05:00`);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: TASHKENT,
    weekday: "short",
  }).format(date);
  const map: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
  const offset = map[weekday] ?? 0;
  date.setUTCDate(date.getUTCDate() - offset);
  return tashkentYmd(date);
}

export function addDaysYmd(ymd: string, days: number): string {
  const date = new Date(`${ymd}T12:00:00+05:00`);
  date.setUTCDate(date.getUTCDate() + days);
  return tashkentYmd(date);
}

export function weekDays(startYmd: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysYmd(startYmd, i));
}

export function tashkentHourMinute(iso: string): { hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TASHKENT,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const map = Object.fromEntries(
    parts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]),
  );
  return { hour: Number(map.hour), minute: Number(map.minute) };
}
