import {
  TELEGRAM_EXPORT_MAX_BYTES,
  TELEGRAM_EXPORT_SAMPLE_MAX,
  TELEGRAM_EXPORT_SAMPLE_MIN,
} from "./style-profile.js";

export interface TelegramExportParseOptions {
  senderName?: string | null;
  ownerTelegramId?: string | null;
  maxBytes?: number;
}

export interface TelegramExportParseResult {
  samples: string[];
  extractedCount: number;
  ownerName: string | null;
}

type ExportMessage = {
  type?: unknown;
  from?: unknown;
  from_id?: unknown;
  text?: unknown;
};

function flattenText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value
    .map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part && typeof part.text === "string") {
        return part.text;
      }
      return "";
    })
    .join("");
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function collectChats(root: Record<string, unknown>): Record<string, unknown>[] {
  if (Array.isArray(root.messages)) return [root];
  const chats = root.chats;
  if (Array.isArray(chats)) {
    return chats.map(asRecord).filter((item): item is Record<string, unknown> => Boolean(item));
  }
  const nested = asRecord(chats);
  if (nested && Array.isArray(nested.list)) {
    return nested.list.map(asRecord).filter((item): item is Record<string, unknown> => Boolean(item));
  }
  return [];
}

function ownerFromExport(root: Record<string, unknown>): { name: string | null; userId: string | null } {
  const personal = asRecord(root.personal_information);
  if (!personal) return { name: null, userId: null };
  const first = typeof personal.first_name === "string" ? personal.first_name.trim() : "";
  const last = typeof personal.last_name === "string" ? personal.last_name.trim() : "";
  const name = [first, last].filter(Boolean).join(" ") || null;
  const rawId = personal.user_id;
  const userId =
    typeof rawId === "number"
      ? String(rawId)
      : typeof rawId === "string" && rawId.trim()
        ? rawId.replace(/^user/i, "")
        : null;
  return { name, userId };
}

function normalizeFromId(value: unknown): string | null {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string" || !value.trim()) return null;
  return value.trim().replace(/^user/i, "");
}

function namesMatch(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function isDoctorMessage(
  message: ExportMessage,
  filters: { senderName: string | null; ownerIds: Set<string> },
): boolean {
  if (message.type && message.type !== "message") return false;
  const from = typeof message.from === "string" ? message.from.trim() : "";
  const fromId = normalizeFromId(message.from_id);
  if (filters.senderName && from && namesMatch(from, filters.senderName)) return true;
  if (fromId && filters.ownerIds.has(fromId)) return true;
  if (!filters.senderName && filters.ownerIds.size === 0 && from) {
    return false;
  }
  return false;
}

function informativeScore(text: string): number {
  let score = 0;
  const length = text.length;
  if (length >= 12 && length <= 280) score += 3;
  else if (length > 280) score += 1;
  if (/assalom|salom|здравствуйте|привет/i.test(text)) score += 2;
  if (/[?]/.test(text)) score += 1;
  if (/\p{Extended_Pictographic}/u.test(text)) score += 1;
  if (/\b(siz|sen|qabul|soat|ertaga|сегодня|завтра)\b/i.test(text)) score += 1;
  return score;
}

export function parseTelegramExportJson(
  raw: string,
  options: TelegramExportParseOptions = {},
): TelegramExportParseResult {
  const maxBytes = options.maxBytes ?? TELEGRAM_EXPORT_MAX_BYTES;
  if (Buffer.byteLength(raw, "utf8") > maxBytes) {
    throw new Error("TELEGRAM_EXPORT_TOO_LARGE");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("TELEGRAM_EXPORT_INVALID");
  }
  const root = asRecord(parsed);
  if (!root) throw new Error("TELEGRAM_EXPORT_INVALID");

  const owner = ownerFromExport(root);
  const senderName = options.senderName?.trim() || owner.name;
  const ownerIds = new Set<string>();
  if (owner.userId) ownerIds.add(owner.userId);
  if (options.ownerTelegramId?.trim()) ownerIds.add(options.ownerTelegramId.trim());

  const extracted: string[] = [];
  for (const chat of collectChats(root)) {
    const messages = Array.isArray(chat.messages) ? chat.messages : [];
    for (const item of messages) {
      const message = asRecord(item) as ExportMessage | null;
      if (!message) continue;
      if (!isDoctorMessage(message, { senderName, ownerIds })) continue;
      const text = flattenText(message.text).replace(/\s+/g, " ").trim();
      if (text.length < 2) continue;
      extracted.push(text);
    }
  }

  const unique = [...new Set(extracted)];
  const ranked = unique
    .map((text) => ({ text, score: informativeScore(text) }))
    .sort((a, b) => b.score - a.score || b.text.length - a.text.length)
    .map((item) => item.text);

  const limit = Math.min(
    TELEGRAM_EXPORT_SAMPLE_MAX,
    Math.max(TELEGRAM_EXPORT_SAMPLE_MIN, Math.min(ranked.length, TELEGRAM_EXPORT_SAMPLE_MAX)),
  );
  const samples = ranked.slice(0, ranked.length <= TELEGRAM_EXPORT_SAMPLE_MAX ? ranked.length : limit);

  return {
    samples,
    extractedCount: extracted.length,
    ownerName: senderName,
  };
}

export function splitPastedStyleSamples(text: string): string[] {
  return text
    .split(/\n{2,}|\n/)
    .map((line) => line.replace(/^\s*[-*\d.)]+\s*/, "").trim())
    .filter((line) => line.length >= 2);
}
