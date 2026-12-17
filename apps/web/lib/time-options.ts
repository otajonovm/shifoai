/** 24-hour HH:MM options in 15-minute steps (Uzbekistan style, no AM/PM). */
export const TIME_OPTIONS_15: string[] = Array.from({ length: 24 * 4 }, (_, index) => {
  const hours = Math.floor(index / 4);
  const minutes = (index % 4) * 15;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
});

export function ensureTimeOption(value: string | null | undefined, fallback = "09:00"): string {
  if (!value) {
    return fallback;
  }
  if (TIME_OPTIONS_15.includes(value)) {
    return value;
  }
  const [h, m] = value.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    return fallback;
  }
  const rounded = Math.round(m / 15) * 15;
  const minutes = rounded === 60 ? 0 : rounded;
  const hours = rounded === 60 ? (h + 1) % 24 : h;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}
