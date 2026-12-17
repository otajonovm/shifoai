import type { NotificationEventType as ApiEvent } from "@shifoai/schemas";

export type DbNotificationEvent =
  | "new_ai_booking"
  | "handoff_requested"
  | "emergency_103";

export type DbDeliveryStatus = "queued" | "sent" | "failed" | "skipped";
export type DbAiRunStatus = "success" | "error" | "rate_limited";

export function toDbEvent(event: ApiEvent): DbNotificationEvent {
  if (event === "NEW_AI_BOOKING") return "new_ai_booking";
  if (event === "HANDOFF_REQUESTED") return "handoff_requested";
  return "emergency_103";
}

export function toApiEvent(event: DbNotificationEvent): ApiEvent {
  if (event === "new_ai_booking") return "NEW_AI_BOOKING";
  if (event === "handoff_requested") return "HANDOFF_REQUESTED";
  return "EMERGENCY_103";
}

export function toApiDeliveryStatus(
  status: DbDeliveryStatus,
): "QUEUED" | "SENT" | "FAILED" | "SKIPPED" {
  if (status === "queued") return "QUEUED";
  if (status === "sent") return "SENT";
  if (status === "failed") return "FAILED";
  return "SKIPPED";
}
