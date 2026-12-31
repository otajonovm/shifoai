import { DENTAL_ADMIN_SYSTEM_PROMPT, buildUserTurn } from "./prompt.js";
import {
  AI_TOOL_NAMES,
  geminiToolDeclarations,
  parseToolCallsFromModelText,
  type AiToolCall,
  type AiToolName,
} from "./tools.js";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_ERROR_SUMMARY_MAX = 180;

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmGeminiFunctionCall {
  name?: string;
  args?: Record<string, unknown>;
  id?: string;
}

export interface LlmGeminiFunctionResponse {
  name?: string;
  response?: Record<string, unknown>;
  id?: string;
}

export interface LlmGeminiPart {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: LlmGeminiFunctionCall;
  functionResponse?: LlmGeminiFunctionResponse;
  [key: string]: unknown;
}

export interface LlmContentTurn {
  role: "user" | "model";
  parts: LlmGeminiPart[];
}

export interface LlmCompletionRequest {
  messages: readonly LlmMessage[];
  /** When set, sent to Gemini as-is (needed to echo functionCall + thoughtSignature). */
  contents?: readonly LlmContentTurn[];
  maxOutputTokens?: number;
  disableTools?: boolean;
}

export interface LlmCompletion {
  text: string;
  inputTokens: number;
  outputTokens: number;
  toolCalls?: AiToolCall[];
  /** Exact model turn to echo back, including thoughtSignature on Gemini 3.5+. */
  modelContent?: LlmContentTurn;
}

export interface AiProvider {
  readonly provider: string;
  readonly model: string;
  complete(request: LlmCompletionRequest): Promise<LlmCompletion>;
}

/** @deprecated Prefer AiProvider — kept for existing call sites. */
export type LlmAdapter = AiProvider;

export interface SttRequest {
  audio: Uint8Array;
  mimeType: string;
  locale?: "uz-Latn" | "ru" | "en";
}

export interface SttResult {
  text: string;
}

export interface SttAdapter {
  readonly provider: string;
  transcribe(request: SttRequest): Promise<SttResult>;
}

export class UnconfiguredLlmAdapter implements LlmAdapter {
  readonly provider = "unconfigured";
  readonly model = "unconfigured";

  complete(_request: LlmCompletionRequest): Promise<LlmCompletion> {
    return Promise.reject(new Error("LLM adapter is not configured"));
  }
}

export class UnconfiguredSttAdapter implements SttAdapter {
  readonly provider = "unconfigured";

  transcribe(_request: SttRequest): Promise<SttResult> {
    return Promise.reject(new Error("STT adapter is not configured"));
  }
}

function lastUserText(request: LlmCompletionRequest): string {
  if (request.contents?.length) {
    for (let i = request.contents.length - 1; i >= 0; i -= 1) {
      const turn = request.contents[i];
      if (turn?.role !== "user") continue;
      const text = turn.parts
        .map((part) => part.text)
        .filter((value): value is string => Boolean(value))
        .join("\n")
        .trim();
      if (text) return text;
    }
  }
  return [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
}

function lastFunctionResponses(request: LlmCompletionRequest): LlmGeminiFunctionResponse[] {
  const last = request.contents?.[request.contents.length - 1];
  if (!last || last.role !== "user") return [];
  return last.parts
    .map((part) => part.functionResponse)
    .filter((value): value is LlmGeminiFunctionResponse => Boolean(value?.name));
}

function mockToolCompletion(text: string, call: AiToolCall, inputTokens: number, outputTokens: number): LlmCompletion {
  return {
    text,
    inputTokens,
    outputTokens,
    toolCalls: [call],
    modelContent: {
      role: "model",
      parts: [
        { text },
        { functionCall: { name: call.name, args: call.arguments } },
      ],
    },
  };
}

function mockReplyAfterTools(responses: readonly LlmGeminiFunctionResponse[]): LlmCompletion {
  const names = responses.map((item) => item.name);
  let text =
    "Tushundim. Qaysi kun va soat sizga qulay — ayting, bo'sh vaqtlarni tekshirib beraman.";

  if (names.includes("handoff_to_doctor")) {
    text = "Bu savolni shifokorga uzatdim. U tez orada javob beradi.";
  } else if (names.includes("book_appointment")) {
    const booked = responses.find((item) => item.name === "book_appointment")?.response;
    text =
      booked?.["ok"] === true
        ? "Qabulingizni yozib qo'ydim. Kelishdan oldin yana bir bor eslatib qo'yaman."
        : "Bu vaqtga yozib bo'lmadi. Boshqa qulay soatni ayting, tekshirib ko'raman.";
  } else if (names.includes("check_available_slots")) {
    const slots = responses.find((item) => item.name === "check_available_slots")?.response?.["slots"];
    if (Array.isArray(slots) && slots.length > 0) {
      const labels = slots
        .slice(0, 3)
        .map((slot) =>
          slot && typeof slot === "object" && "startAt" in slot ? String(slot.startAt) : "",
        )
        .filter(Boolean);
      text = labels.length
        ? `Shu kuni ochiq vaqtlar bor. Sizga ${labels.join(", ")} qulaymi?`
        : "Shu kuni ochiq vaqtlar bor. Qaysi soat sizga qulay?";
    } else {
      text = "Shu kuni bo'sh vaqt ko'rinmadi. Boshqa kunni ayting, tekshirib beraman.";
    }
  } else if (names.includes("get_clinic_services")) {
    text =
      "Xizmatlar bo'yicha yordam bera olaman. Qaysi muolaja kerak va qaysi kun sizga qulay?";
  } else if (names.includes("cancel_appointment")) {
    text = "Qabulni bekor qildim. Boshqa kun kerak bo'lsa, yozib qo'yaman.";
  }

  return {
    text,
    inputTokens: 18,
    outputTokens: 24,
    toolCalls: [],
    modelContent: { role: "model", parts: [{ text }] },
  };
}

/** Deterministic offline provider for CI / unit tests / missing GEMINI_API_KEY. */
export class MockAiProvider implements AiProvider {
  readonly provider = "mock";
  readonly model = "mock";

  complete(request: LlmCompletionRequest): Promise<LlmCompletion> {
    const toolResults = lastFunctionResponses(request);
    if (toolResults.length) {
      return Promise.resolve(mockReplyAfterTools(toolResults));
    }

    const lastUser = lastUserText(request);
    const lower = lastUser.toLowerCase();

    if (/slot|bo'?sh|свобод|band\s*qil|yozib|запись|book/.test(lower)) {
      const text = "Xizmat va sana uchun bo'sh vaqtlarni tekshiraman.";
      return Promise.resolve(
        mockToolCompletion(
          text,
          {
            name: "check_available_slots",
            arguments: { date: "2026-12-18", serviceId: "svc_demo" },
          },
          40,
          30,
        ),
      );
    }

    if (/narx|цена|price|xizmat|услуг/.test(lower)) {
      const text = "Xizmatlar ro'yxatini ko'rsataman.";
      return Promise.resolve(
        mockToolCompletion(text, { name: "get_clinic_services", arguments: {} }, 30, 20),
      );
    }

    if (/shifokor|врач|doctor|muzokara|переговор/.test(lower)) {
      const text = "Bu savol uchun shifokorga uzataman.";
      return Promise.resolve(
        mockToolCompletion(
          text,
          { name: "handoff_to_doctor", arguments: { reason: "Klinik / murakkab savol" } },
          25,
          25,
        ),
      );
    }

    const text =
      "Assalomu alaykum! Men ShifoAI — kabinet admin yordamchisiman. Qabul yozish, xizmatlar yoki bo'sh vaqtlar bo'yicha yordam beraman.";
    return Promise.resolve({
      text,
      inputTokens: 20,
      outputTokens: 28,
      toolCalls: [],
      modelContent: { role: "model", parts: [{ text }] },
    });
  }
}

type GeminiContentPart = LlmGeminiPart & {
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
};

function sanitizeGeminiErrorText(value: string, apiKey: string): string {
  let text = value.replace(/\s+/g, " ").trim();
  if (apiKey) {
    text = text.split(apiKey).join("[redacted]");
  }
  text = text.replace(/([?&]key=)[^&\s]+/gi, "$1[redacted]");
  text = text.replace(/https?:\/\/[^\s]+/gi, "[redacted-url]");
  if (text.length > GEMINI_ERROR_SUMMARY_MAX) {
    text = `${text.slice(0, GEMINI_ERROR_SUMMARY_MAX - 1)}…`;
  }
  return text;
}

async function readGeminiErrorSummary(response: Response, apiKey: string): Promise<string> {
  try {
    const raw = await response.text();
    if (!raw.trim()) return "";
    try {
      const parsed = JSON.parse(raw) as {
        error?: { message?: unknown; status?: unknown };
      };
      const status = typeof parsed.error?.status === "string" ? parsed.error.status : "";
      const message = typeof parsed.error?.message === "string" ? parsed.error.message : "";
      const summary = [status, message].filter(Boolean).join(": ");
      return sanitizeGeminiErrorText(summary || raw, apiKey);
    } catch {
      return sanitizeGeminiErrorText(raw, apiKey);
    }
  } catch {
    return "";
  }
}

function contentsFromRequest(request: LlmCompletionRequest): LlmContentTurn[] {
  if (request.contents?.length) {
    return request.contents.map((turn) => ({
      role: turn.role,
      parts: turn.parts.map((part) => ({ ...part })),
    }));
  }
  return request.messages
    .filter((m) => m.role !== "system")
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));
}

function isAiToolName(name: string): name is AiToolName {
  return (AI_TOOL_NAMES as readonly string[]).includes(name);
}

export class GeminiAiProvider implements AiProvider {
  readonly provider = "gemini";
  readonly model: string;

  constructor(
    private readonly apiKey: string,
    model = process.env["GEMINI_MODEL"] || DEFAULT_GEMINI_MODEL,
  ) {
    this.model = model;
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletion> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent?key=${encodeURIComponent(this.apiKey)}`;
    const system =
      request.messages.find((m) => m.role === "system")?.content ?? DENTAL_ADMIN_SYSTEM_PROMPT;
    const contents = contentsFromRequest(request);

    const payload: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: {
        maxOutputTokens: request.maxOutputTokens ?? 1024,
        temperature: 0.4,
      },
    };
    if (!request.disableTools) {
      payload["tools"] = [{ functionDeclarations: geminiToolDeclarations }];
    }

    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const summary = await readGeminiErrorSummary(response, this.apiKey);
      throw new Error(
        summary ? `Gemini API error ${response.status}: ${summary}` : `Gemini API error ${response.status}`,
      );
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: {
          role?: string;
          parts?: GeminiContentPart[];
        };
      }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };

    const rawParts = data.candidates?.[0]?.content?.parts ?? [];
    const visibleParts = rawParts.filter((part) => part.thought !== true);
    const textParts = visibleParts
      .map((p) => p.text)
      .filter((value): value is string => Boolean(value))
      .join("\n");
    const toolCalls: AiToolCall[] = visibleParts
      .filter((p) => p.functionCall?.name && isAiToolName(p.functionCall.name))
      .map((p) => ({
        name: p.functionCall!.name as AiToolName,
        arguments: p.functionCall!.args ?? {},
        ...(p.functionCall!.id ? { id: p.functionCall!.id } : {}),
        ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : {}),
      }));

    const text = textParts;
    return {
      text,
      inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
      toolCalls: toolCalls.length ? toolCalls : parseToolCallsFromModelText(text),
      modelContent: {
        role: "model",
        parts: rawParts.map((part) => ({ ...part })),
      },
    };
  }
}

export function createAiProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): AiProvider {
  const key = env["GEMINI_API_KEY"]?.trim();
  if (!key) {
    if (env["NODE_ENV"] === "production") {
      console.error(
        JSON.stringify({
          event: "gemini_api_key_missing",
          nodeEnv: "production",
        }),
      );
      return new UnconfiguredLlmAdapter();
    }
    return new MockAiProvider();
  }
  return new GeminiAiProvider(key, env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL);
}

export { DENTAL_ADMIN_SYSTEM_PROMPT, buildUserTurn };
