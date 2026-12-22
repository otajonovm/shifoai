import { sanitizePatientReply } from "./conversation-loop.js";
import { maskPii } from "./mask.js";
import type { LlmContentTurn } from "./provider.js";

export interface HistoryMessage {
  senderType: string;
  body: string | null;
}

export interface MaskedHistory {
  contents: LlmContentTurn[];
  tokens: Record<string, string>;
}

function roleForSender(senderType: string): "user" | "model" | null {
  if (senderType === "patient") return "user";
  if (senderType === "ai" || senderType === "doctor") return "model";
  return null;
}

/** Recent patient/assistant turns with PII masked, as Gemini user/model contents. */
export function buildMaskedHistoryContents(
  messages: readonly HistoryMessage[],
  knownNames: readonly string[] = [],
): MaskedHistory {
  const tokens: Record<string, string> = {};
  const contents: LlmContentTurn[] = [];

  for (const message of messages) {
    const role = roleForSender(message.senderType);
    const rawBody = message.body?.trim();
    if (!role || !rawBody) continue;
    const body = message.senderType === "ai" ? sanitizePatientReply(rawBody) : rawBody;
    if (!body) continue;
    const masked = maskPii(body, knownNames);
    Object.assign(tokens, masked.tokens);
    contents.push({
      role,
      parts: [{ text: masked.masked }],
    });
  }

  return { contents, tokens };
}
