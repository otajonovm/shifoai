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

export function instagramWebhookLabel(subscribed: boolean): string {
  return subscribed ? "Faol" : "Faol emas";
}

export function instagramWebhookTone(subscribed: boolean): BadgeTone {
  return subscribed ? "success" : "warning";
}

export function instagramWebhookTestMessage(subscribed: boolean): string {
  return subscribed ? "Webhook obunasi faol." : "Webhook obunasi faol emas.";
}

export function instagramConnectSuccessMessage(): string {
  return "Instagram hisobi ulandi. Endi bemorlar Direct orqali yozishi mumkin.";
}

export function instagramOAuthErrorMessage(code: string | null): string | null {
  if (!code) return null;
  if (code === "access_denied") {
    return "Ulanish bekor qilindi. Qayta ulash uchun tugmani bosing.";
  }
  if (code === "invalid_state") {
    return "Ulanish so'rovi eskirgan. Qayta urinib ko'ring.";
  }
  if (code === "not_configured") {
    return "Instagram ulanishi hali yoqilmagan. Administrator sozlagach, qayta urinib ko'ring.";
  }
  if (code === "account_in_use") {
    return "Bu Instagram hisobi boshqa kabinetga ulangan.";
  }
  if (code === "encryption_unconfigured") {
    return "Server sozlamasi to'liq emas. Administratorga murojaat qiling.";
  }
  if (code === "profile_failed") {
    return "Professional Instagram hisobi topilmadi. Business yoki Creator hisobi bilan kiring.";
  }
  if (code === "token_exchange_failed") {
    return "Instagram tokenini olishda xato bo'ldi. Qayta urinib ko'ring.";
  }
  return "Instagram ulanmadi. Qayta urinib ko'ring.";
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
