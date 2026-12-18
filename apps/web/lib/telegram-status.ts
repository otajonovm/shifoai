import type { TelegramConnectionStatus } from "@shifoai/schemas";
import type { BadgeTone } from "@shifoai/ui";

export function telegramStatusLabel(status: TelegramConnectionStatus): string {
  if (status === "connected") return "Ulangan";
  if (status === "disabled") return "To'xtatilgan";
  return "Ulanmagan";
}

export function telegramStatusTone(status: TelegramConnectionStatus): BadgeTone {
  if (status === "connected") return "success";
  if (status === "disabled") return "warning";
  return "neutral";
}
