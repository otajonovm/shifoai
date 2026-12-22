import type { InstagramConnection } from "@shifoai/schemas";
import type { BadgeTone } from "@shifoai/ui";

export function instagramStatusLabel(connection: Pick<InstagramConnection, "configured" | "connected" | "status">): string {
  if (!connection.configured) return "Meta sozlanmagan";
  if (connection.status === "error") return "Xato";
  if (connection.connected) return "Ulangan";
  return "Ulanmagan";
}

export function instagramStatusTone(
  connection: Pick<InstagramConnection, "configured" | "connected" | "status">,
): BadgeTone {
  if (!connection.configured) return "warning";
  if (connection.status === "error") return "danger";
  if (connection.connected) return "success";
  return "neutral";
}

export function formatTashkentDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
