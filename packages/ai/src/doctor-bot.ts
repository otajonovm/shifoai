import { createHash, timingSafeEqual } from "node:crypto";

export const TELEGRAM_LINK_TOKEN_TTL_MS = 10 * 60 * 1000;
export const DOCTOR_BOT_UPDATE_DEDUPE_TTL_SECONDS = 24 * 60 * 60;

export function hashTelegramLinkToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function verifyDoctorBotWebhookSecret(
  provided: string | undefined,
  expected: string | null | undefined,
): boolean {
  if (!expected) return true;
  if (!provided) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export type DoctorBotCallback =
  | { kind: "appointment"; appointmentId: string; action: "came" | "noshow" }
  | { kind: "conversation"; conversationId: string; action: "pause" | "resume" }
  | { kind: "pending"; pendingId: string; action: "confirm" | "cancel" };

const CALLBACK_RE =
  /^v1:(att|conv|pend):([A-Za-z0-9_-]{8,64}):(came|noshow|pause|resume|ok|no)$/;

export function parseDoctorBotCallback(data: string | undefined | null): DoctorBotCallback | null {
  if (!data) return null;
  const match = CALLBACK_RE.exec(data);
  if (!match) return null;
  const [, scope, id, action] = match;
  if (!scope || !id || !action) return null;
  if (scope === "att" && (action === "came" || action === "noshow")) {
    return { kind: "appointment", appointmentId: id, action };
  }
  if (scope === "conv" && (action === "pause" || action === "resume")) {
    return { kind: "conversation", conversationId: id, action };
  }
  if (scope === "pend" && (action === "ok" || action === "no")) {
    return { kind: "pending", pendingId: id, action: action === "ok" ? "confirm" : "cancel" };
  }
  return null;
}

export interface DoctorBotTelegramUser {
  id: number;
}

export interface DoctorBotVoice {
  file_id: string;
  duration?: number;
  mime_type?: string;
  file_size?: number;
}

export interface DoctorBotAudio {
  file_id: string;
  duration?: number;
  mime_type?: string;
  file_size?: number;
  file_name?: string;
}

export interface DoctorBotMessage {
  message_id: number;
  text?: string;
  chat: { id: number };
  from?: DoctorBotTelegramUser;
  voice?: DoctorBotVoice;
  audio?: DoctorBotAudio;
}

export interface DoctorBotCallbackQuery {
  id: string;
  data?: string;
  from: DoctorBotTelegramUser;
  message?: DoctorBotMessage;
}

export interface DoctorBotUpdate {
  update_id: number;
  message?: DoctorBotMessage;
  callback_query?: DoctorBotCallbackQuery;
}

export function parseDoctorBotUpdate(raw: unknown): DoctorBotUpdate | null {
  if (!raw || typeof raw !== "object") return null;
  const update = raw as Record<string, unknown>;
  if (typeof update["update_id"] !== "number" || !Number.isInteger(update["update_id"])) {
    return null;
  }
  return raw as DoctorBotUpdate;
}

export function startPayload(text: string | undefined): string | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed.startsWith("/start")) return null;
  const payload = trimmed.slice("/start".length).trim();
  return payload.length > 0 ? payload : "";
}

export function isTodayCommand(text: string | undefined): boolean {
  if (!text) return false;
  const command = text.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  return command === "/today" || command === "/bugun" || command.startsWith("/today@") || command.startsWith("/bugun@");
}

export function isSlashCommand(text: string | undefined): boolean {
  return Boolean(text?.trim().startsWith("/"));
}

export const DOCTOR_VOICE_MAX_BYTES = 5 * 1024 * 1024;
export const DOCTOR_VOICE_MAX_SECONDS = 120;

export function doctorVoiceAttachment(message: DoctorBotMessage): {
  fileId: string;
  duration: number | null;
  mimeType: string;
  fileSize: number | null;
} | null {
  const voice = message.voice;
  if (voice?.file_id) {
    return {
      fileId: voice.file_id,
      duration: typeof voice.duration === "number" ? voice.duration : null,
      mimeType: voice.mime_type?.trim() || "audio/ogg",
      fileSize: typeof voice.file_size === "number" ? voice.file_size : null,
    };
  }
  const audio = message.audio;
  if (audio?.file_id) {
    return {
      fileId: audio.file_id,
      duration: typeof audio.duration === "number" ? audio.duration : null,
      mimeType: audio.mime_type?.trim() || "audio/mpeg",
      fileSize: typeof audio.file_size === "number" ? audio.file_size : null,
    };
  }
  return null;
}
