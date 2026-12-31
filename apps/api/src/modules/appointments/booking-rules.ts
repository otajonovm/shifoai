export const SLOT_IN_PAST = "SLOT_IN_PAST";
export const SLOT_UNAVAILABLE = "SLOT_UNAVAILABLE";

export const SLOT_IN_PAST_MESSAGE = "O'tgan vaqtga yozib bo'lmaydi.";
export const SLOT_UNAVAILABLE_MESSAGE =
  "Bu vaqt bo'sh slotlar ro'yxatida yo'q. Iltimos, bo'sh vaqtlarni qayta tekshiring.";

export function parseAppointmentStart(startAt: string): Date {
  const startsAt = new Date(startAt);
  if (Number.isNaN(startsAt.getTime())) {
    throw new Error("INVALID_START");
  }
  return startsAt;
}

export function isPastStart(startsAt: Date, now = new Date()): boolean {
  return startsAt.getTime() < now.getTime();
}

export function slotMatchesAvailable(
  startsAt: Date,
  slots: ReadonlyArray<{ startAt: string }>,
): boolean {
  const startMs = startsAt.getTime();
  return slots.some((slot) => new Date(slot.startAt).getTime() === startMs);
}

export function bookingSourceForChannel(
  channel: "telegram_business" | "instagram" | "demo" | "whatsapp" | string,
): "telegram_business" | "instagram" | "whatsapp" | "manual" {
  if (channel === "instagram") return "instagram";
  if (channel === "telegram_business") return "telegram_business";
  if (channel === "whatsapp") return "whatsapp";
  return "telegram_business";
}
