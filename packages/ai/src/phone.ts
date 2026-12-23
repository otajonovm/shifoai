export const INVALID_BOOKING_PHONE_ERROR =
  "Phone number looks incomplete or invalid. Politely ask the patient to double-check and resend it, for example +998 90 123 45 67. Do not save or book with the previous digits.";

export type AiBookingPhoneResult =
  | { ok: true; phone: string }
  | { ok: false; error: string };

/** Strip spaces, dashes, and parentheses from a patient-supplied phone. */
export function stripPhoneFormatting(raw: string): string {
  return raw.trim().replace(/[\s\-().]/g, "");
}

/**
 * Normalize a phone captured by the AI booking tool.
 * Accepts Uzbekistan local forms and already-international +E.164-like values.
 * Rejects bare digit strings that are not a recognizable UZ or +country form.
 */
export function normalizeAiBookingPhone(raw: string): AiBookingPhoneResult {
  const stripped = stripPhoneFormatting(raw);
  if (!stripped || stripped.startsWith("[")) {
    return { ok: false, error: INVALID_BOOKING_PHONE_ERROR };
  }

  const hasPlus = stripped.startsWith("+");
  const digits = stripped.replace(/\D/g, "");
  if (!digits) {
    return { ok: false, error: INVALID_BOOKING_PHONE_ERROR };
  }

  if (!hasPlus && /^\d{9}$/.test(digits)) {
    return { ok: true, phone: `+998${digits}` };
  }
  if (!hasPlus && digits.startsWith("998") && digits.length === 12) {
    return { ok: true, phone: `+${digits}` };
  }
  if (!hasPlus && digits.startsWith("0") && digits.length === 10) {
    return { ok: true, phone: `+998${digits.slice(1)}` };
  }
  if (hasPlus && /^\d{9,15}$/.test(digits)) {
    return { ok: true, phone: `+${digits}` };
  }

  return { ok: false, error: INVALID_BOOKING_PHONE_ERROR };
}
