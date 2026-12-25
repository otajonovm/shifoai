const TASHKENT_TZ = "Asia/Tashkent";

export interface WorkingHoursInput {
  weekday: number;
  isOpen: boolean;
  startTime: string | null;
  endTime: string | null;
  breaks: Array<{ start: string; end: string }>;
}

export interface BusyInterval {
  startMs: number;
  endMs: number;
}

export interface SlotInterval {
  startAt: string;
  endAt: string;
}

function timeToMinutes(value: string): number {
  const [hours, minutes] = value.split(":").map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

export function tashkentWeekday(dateYmd: string): number {
  const probe = new Date(`${dateYmd}T12:00:00+05:00`);
  const wd = new Intl.DateTimeFormat("en-US", {
    timeZone: TASHKENT_TZ,
    weekday: "short",
  }).format(probe);
  const map: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  return map[wd] ?? 1;
}

export function tashkentYmd(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TASHKENT_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function tashkentHm(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TASHKENT_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function tashkentDateTime(dateYmd: string, hm: string): Date {
  return new Date(`${dateYmd}T${hm}:00+05:00`);
}

export function tashkentDayBounds(dateYmd: string): { from: Date; to: Date } {
  return {
    from: tashkentDateTime(dateYmd, "00:00"),
    to: new Date(`${dateYmd}T23:59:59.999+05:00`),
  };
}

export function addCalendarDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${utc.getUTCFullYear()}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())}`;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function tashkentMinutesSinceMidnight(date: Date): number {
  const hm = tashkentHm(date);
  return timeToMinutes(hm);
}

export function generateSlots(input: {
  dateYmd: string;
  durationMinutes: number;
  bufferMinutes: number;
  workingHours: WorkingHoursInput[];
  busy: BusyInterval[];
  now?: Date;
}): SlotInterval[] {
  const duration = input.durationMinutes;
  const buffer = Math.max(0, input.bufferMinutes);
  const step = duration + buffer;
  if (duration < 1) return [];

  const weekday = tashkentWeekday(input.dateYmd);
  const day = input.workingHours.find((row) => row.weekday === weekday);
  if (!day || !day.isOpen || !day.startTime || !day.endTime) return [];

  const dayStart = timeToMinutes(day.startTime);
  const dayEnd = timeToMinutes(day.endTime);
  const breaks = day.breaks
    .map((item) => ({ start: timeToMinutes(item.start), end: timeToMinutes(item.end) }))
    .filter((item) => item.end > item.start);

  const now = input.now ?? new Date();
  const todayYmd = tashkentYmd(now);
  const nowMinutes = input.dateYmd === todayYmd ? tashkentMinutesSinceMidnight(now) : -1;

  const slots: SlotInterval[] = [];
  for (let startMin = dayStart; startMin + duration <= dayEnd; startMin += step) {
    const endMin = startMin + duration;
    if (nowMinutes >= 0 && startMin < nowMinutes) continue;
    if (breaks.some((item) => overlaps(startMin, endMin, item.start, item.end))) continue;

    const startAt = tashkentDateTime(
      input.dateYmd,
      `${String(Math.floor(startMin / 60)).padStart(2, "0")}:${String(startMin % 60).padStart(2, "0")}`,
    );
    const endAt = new Date(startAt.getTime() + duration * 60_000);
    const blockEnd = new Date(startAt.getTime() + step * 60_000);
    const conflict = input.busy.some((busy) =>
      overlaps(startAt.getTime(), blockEnd.getTime(), busy.startMs, busy.endMs),
    );
    if (conflict) continue;
    slots.push({ startAt: startAt.toISOString(), endAt: endAt.toISOString() });
  }
  return slots;
}

export function appointmentBlockEndMs(params: {
  startsAt: Date;
  endsAt: Date | null;
  bufferMinutes: number;
  fallbackDurationMinutes: number;
}): number {
  const startMs = params.startsAt.getTime();
  const endBase = params.endsAt?.getTime() ?? startMs + params.fallbackDurationMinutes * 60_000;
  return endBase + Math.max(0, params.bufferMinutes) * 60_000;
}

export function intervalsOverlap(
  startMs: number,
  endMs: number,
  otherStartMs: number,
  otherEndMs: number,
): boolean {
  return overlaps(startMs, endMs, otherStartMs, otherEndMs);
}
