import { timeToMinutes } from "@shifoai/schemas";

export const TASHKENT_TZ = "Asia/Tashkent";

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

/** ISO weekday 1=Mon … 7=Sun for a calendar date in Asia/Tashkent. */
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

export function tashkentParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TASHKENT_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const map = Object.fromEntries(
    parts.filter((p) => p.type !== "literal").map((p) => [p.type, p.value]),
  );
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
  };
}

export function tashkentYmd(date = new Date()): string {
  const { year, month, day } = tashkentParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Local wall-clock minutes since midnight in Tashkent. */
export function tashkentMinutesSinceMidnight(date: Date): number {
  const { hour, minute } = tashkentParts(date);
  return hour * 60 + minute;
}

/** Instant for YYYY-MM-DD + HH:mm in Asia/Tashkent. */
export function tashkentDateTime(dateYmd: string, hm: string): Date {
  return new Date(`${dateYmd}T${hm}:00+05:00`);
}

export function addMinutesIso(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Generate available slots for a solo 1-chair doctor in Asia/Tashkent.
 * Step size = duration + buffer. Skips breaks, busy intervals, and past times for today.
 */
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
  if (duration < 1) {
    return [];
  }

  const weekday = tashkentWeekday(input.dateYmd);
  const day = input.workingHours.find((row) => row.weekday === weekday);
  if (!day || !day.isOpen || !day.startTime || !day.endTime) {
    return [];
  }

  const dayStart = timeToMinutes(day.startTime);
  const dayEnd = timeToMinutes(day.endTime);
  const breaks = day.breaks
    .map((b) => ({ start: timeToMinutes(b.start), end: timeToMinutes(b.end) }))
    .filter((b) => b.end > b.start);

  const now = input.now ?? new Date();
  const todayYmd = tashkentYmd(now);
  const nowMinutes =
    input.dateYmd === todayYmd ? tashkentMinutesSinceMidnight(now) : -1;

  const slots: SlotInterval[] = [];
  for (let startMin = dayStart; startMin + duration <= dayEnd; startMin += step) {
    const endMin = startMin + duration;
    if (nowMinutes >= 0 && startMin < nowMinutes) {
      continue;
    }
    const inBreak = breaks.some((b) => overlaps(startMin, endMin, b.start, b.end));
    if (inBreak) {
      continue;
    }

    const startAt = tashkentDateTime(
      input.dateYmd,
      `${String(Math.floor(startMin / 60)).padStart(2, "0")}:${String(startMin % 60).padStart(2, "0")}`,
    );
    const endAt = new Date(startAt.getTime() + duration * 60_000);
    const blockEnd = new Date(startAt.getTime() + step * 60_000);

    const conflict = input.busy.some((busy) =>
      overlaps(startAt.getTime(), blockEnd.getTime(), busy.startMs, busy.endMs),
    );
    if (conflict) {
      continue;
    }

    slots.push({
      startAt: startAt.toISOString(),
      endAt: endAt.toISOString(),
    });
  }

  return slots;
}

/** Count free slots for a date (used by Today KPIs). */
export function countFreeSlots(input: Parameters<typeof generateSlots>[0]): number {
  return generateSlots(input).length;
}
