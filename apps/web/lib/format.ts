const NNBSP = "\u202F";

/** "100000" -> "100 000 so'm" using narrow no-break spaces. */
export function formatUzs(amount: number): string {
  const digits = String(Math.trunc(Math.abs(amount)));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, NNBSP);
  return `${amount < 0 ? "-" : ""}${grouped}${NNBSP}so'm`;
}

const TIMEZONE_LABELS: Record<string, string> = {
  "Asia/Tashkent": "Toshkent (UTC+5)",
};

export function formatTimezone(timezone: string): string {
  return TIMEZONE_LABELS[timezone] ?? timezone;
}
