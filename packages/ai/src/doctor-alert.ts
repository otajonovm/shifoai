export type DoctorAlertEvent =
  | "NEW_AI_BOOKING"
  | "HANDOFF_REQUESTED"
  | "EMERGENCY_103";

export function formatDoctorAlert(params: {
  eventType: DoctorAlertEvent;
  clinicName: string;
  patientLabel?: string | null;
  detail?: string | null;
  whenLabel?: string | null;
}): string {
  const patient = params.patientLabel?.trim() || "Bemor";
  const detail = params.detail?.trim();
  const when = params.whenLabel?.trim();

  if (params.eventType === "EMERGENCY_103") {
    return [
      "🚨 103 — shoshilinch holat",
      `Klinika: ${params.clinicName}`,
      `Bemor: ${patient}`,
      detail ? `Sabab: ${detail}` : null,
      "ShifoAI panelidan Chatlar bo'limini oching.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (params.eventType === "HANDOFF_REQUESTED") {
    return [
      "✋ Sizni kutmoqda",
      `Klinika: ${params.clinicName}`,
      `Bemor: ${patient}`,
      detail ? `Sabab: ${detail}` : null,
      "Javob berish uchun Chatlar bo'limiga kiring.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  return [
    "✅ AI yangi qabul yozdi",
    `Klinika: ${params.clinicName}`,
    `Bemor: ${patient}`,
    when ? `Vaqt: ${when}` : null,
    detail ? `Xizmat: ${detail}` : null,
    "Kalendarda tekshirib chiqing.",
  ]
    .filter(Boolean)
    .join("\n");
}
