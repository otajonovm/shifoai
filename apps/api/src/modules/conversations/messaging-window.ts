export const WINDOW_MS = 24 * 60 * 60 * 1000;

/** Instagram / Telegram Business reply window from the patient's last inbound message. */
export function within24h(lastPatientMessageAt: Date | null, now = new Date()): boolean {
  if (!lastPatientMessageAt) return false;
  return now.getTime() - lastPatientMessageAt.getTime() <= WINDOW_MS;
}
