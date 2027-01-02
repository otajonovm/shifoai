const PHONE_RE = /\+?\d[\d\s\-()]{7,}\d/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

/** Strip likely PII from technical error summaries shown to Super Admin. */
export function sanitizeAdminErrorSummary(raw: string | null | undefined): string {
  const text = (raw ?? "unknown_error").replace(/\s+/g, " ").trim();
  if (/\b(patient|bemor|fullName|medicalNotes|message body)\b/i.test(text)) {
    return "handler_failed";
  }
  const stripped = text.replace(PHONE_RE, "[phone]").replace(EMAIL_RE, "[email]");
  return stripped.slice(0, 180) || "unknown_error";
}

export function assertNoPatientFields(payload: unknown): void {
  const blob = JSON.stringify(payload);
  if (/"fullName"|"phoneE164"|"medicalNotes"|"messageBody"|"body":/.test(blob) && /patient/i.test(blob)) {
    throw new Error("Admin payload must not include patient PII");
  }
}
