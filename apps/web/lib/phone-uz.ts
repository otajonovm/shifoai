/** Format +998XXXXXXXXX as "+998 90 123 45 67". */
export function formatUzPhoneDisplay(phone: string | null | undefined): string {
  if (!phone) {
    return "—";
  }
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("998")) {
    return `+998 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8, 10)} ${digits.slice(10, 12)}`;
  }
  return phone;
}

/** Normalize user input toward +998XXXXXXXXX. */
export function normalizeUzPhoneInput(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+998") && digits.length >= 13) {
    return digits.slice(0, 13);
  }
  if (digits.startsWith("998") && digits.length >= 12) {
    return `+${digits.slice(0, 12)}`;
  }
  if (digits.startsWith("0") && digits.length >= 10) {
    return `+998${digits.slice(1, 10)}`;
  }
  const only = digits.replace(/\D/g, "");
  if (only.length <= 9) {
    return only ? `+998${only}` : "";
  }
  if (only.startsWith("998")) {
    return `+${only.slice(0, 12)}`;
  }
  return `+998${only.slice(-9)}`;
}

export function isValidUzPhone(phone: string): boolean {
  return /^\+998\d{9}$/.test(phone);
}
