const WEEKDAYS_UZ = [
  "Yakshanba",
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
] as const;

const MONTHS_UZ = [
  "yanvar",
  "fevral",
  "mart",
  "aprel",
  "may",
  "iyun",
  "iyul",
  "avgust",
  "sentabr",
  "oktabr",
  "noyabr",
  "dekabr",
] as const;

interface TashkentParts {
  weekday: string;
  day: string;
  month: string;
  year: string;
}

function tashkentParts(date: Date): TashkentParts {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    weekday: "short",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);

  const map = Object.fromEntries(
    parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
  ) as Record<string, string>;

  const weekdayIndex: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const weekday = WEEKDAYS_UZ[weekdayIndex[map.weekday ?? "Mon"] ?? 1];
  const month = MONTHS_UZ[Number(map.month) - 1] ?? "yanvar";
  return { weekday, day: map.day ?? "1", month, year: map.year ?? "" };
}

/** Formats a date in Uzbek Latin for Asia/Tashkent, 24h calendar day. */
export function formatTashkentDate(date = new Date()): string {
  const { weekday, day, month, year } = tashkentParts(date);
  return `${weekday}, ${day}-${month} ${year} · Toshkent vaqti`;
}

/** Short variant for page headers: "Payshanba, 17-dekabr". */
export function formatTashkentDateShort(date = new Date()): string {
  const { weekday, day, month } = tashkentParts(date);
  return `${weekday}, ${day}-${month}`;
}
