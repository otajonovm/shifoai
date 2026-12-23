import type {
  InstagramAccountCheck,
  InstagramConnection,
  InstagramConnectionTest,
  InstagramConversationsCheck,
  InstagramGraphDiagnosticError,
  InstagramTokenDebug,
} from "@shifoai/schemas";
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

export function instagramDiagnosticErrorText(
  error: InstagramGraphDiagnosticError | null | undefined,
): string | null {
  if (!error) return null;
  const parts = [error.message];
  if (error.code != null) parts.push(`code ${error.code}`);
  if (error.error_subcode != null) parts.push(`subcode ${error.error_subcode}`);
  return parts.join(" · ");
}

export function instagramTokenDebugSummary(debug: InstagramTokenDebug | null): string {
  if (!debug) return "Token diagnostikasi o'tkazilmadi.";
  if (!debug.ok) {
    return instagramDiagnosticErrorText(debug.error) ?? "Tokenni Meta orqali tekshirib bo'lmadi.";
  }
  const validity =
    debug.isValid === true ? "Token yaroqli" : debug.isValid === false ? "Token yaroqsiz" : "Token holati noma'lum";
  const scopes = debug.scopes.length > 0 ? debug.scopes.join(", ") : "ruxsatlar yo'q";
  const granular =
    debug.granularScopes.length > 0
      ? debug.granularScopes.map((item) => `${item.scope} (${item.targetIdsCount})`).join(", ")
      : "granular ruxsatlar yo'q";
  return `${validity}. Tur: ${debug.type ?? "noma'lum"}. Ruxsatlar: ${scopes}. Granular: ${granular}.`;
}

export function instagramConversationsCheckSummary(
  check: InstagramConversationsCheck | null,
): string {
  if (!check) return "Conversations API tekshiruvi o'tkazilmadi.";
  if (!check.ok) {
    return `Conversations API xatosi: ${instagramDiagnosticErrorText(check.error) ?? "noma'lum xato"}`;
  }
  const latest = check.latestUpdatedTime
    ? ` Oxirgi yangilanish: ${formatTashkentDateTime(check.latestUpdatedTime)}.`
    : "";
  return `Conversations API ishladi. Suhbatlar soni: ${check.count ?? 0}.${latest}`;
}

export function instagramAccountCheckSummary(check: InstagramAccountCheck | null): string {
  if (!check) return "Hisob tekshiruvi o'tkazilmadi.";
  if (!check.ok) {
    return `Hisob tekshiruvi xatosi: ${instagramDiagnosticErrorText(check.error) ?? "noma'lum xato"}`;
  }
  return check.accountType
    ? `Hisob turi: ${check.accountType}.`
    : "Hisob tasdiqlandi, lekin accountType qaytmadi.";
}

export function instagramTestDiagnosticLines(result: InstagramConnectionTest): string[] {
  return [
    instagramTokenDebugSummary(result.tokenDebug),
    instagramConversationsCheckSummary(result.conversationsCheck),
    instagramAccountCheckSummary(result.accountCheck),
  ];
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
