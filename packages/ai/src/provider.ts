import { DENTAL_ADMIN_SYSTEM_PROMPT, buildUserTurn } from "./prompt.js";
import { geminiToolDeclarations, parseToolCallsFromModelText, type AiToolCall } from "./tools.js";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_ERROR_SUMMARY_MAX = 180;

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmCompletionRequest {
  messages: readonly LlmMessage[];
  maxOutputTokens?: number;
}

export interface LlmCompletion {
  text: string;
  inputTokens: number;
  outputTokens: number;
  toolCalls?: AiToolCall[];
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

/** Deterministic offline provider for CI / unit tests / missing GEMINI_API_KEY. */
export class MockAiProvider implements AiProvider {
  readonly provider = "mock";
  readonly model = "mock";

  complete(request: LlmCompletionRequest): Promise<LlmCompletion> {
    const lastUser = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const lower = lastUser.toLowerCase();

    if (/slot|bo'?sh|свобод|band\s*qil|yozib|запись|book/.test(lower)) {
      const text =
        "Xizmat va sana uchun bo'sh vaqtlarni tekshiraman.\n```json\n{\"tool\":\"check_available_slots\",\"arguments\":{\"date\":\"2026-12-18\",\"serviceId\":\"svc_demo\"}}\n```";
      return Promise.resolve({
        text,
        inputTokens: 40,
        outputTokens: 30,
        toolCalls: parseToolCallsFromModelText(text),
      });
    }

    if (/narx|цена|price|xizmat|услуг/.test(lower)) {
      const text =
        "Xizmatlar ro'yxatini ko'rsataman.\n```json\n{\"tool\":\"get_clinic_services\",\"arguments\":{}}\n```";
      return Promise.resolve({
        text,
        inputTokens: 30,
        outputTokens: 20,
        toolCalls: parseToolCallsFromModelText(text),
      });
    }

    if (/shifokor|врач|doctor|muzokara|переговор/.test(lower)) {
      const text =
        "Bu savol uchun shifokorga uzataman.\n```json\n{\"tool\":\"handoff_to_doctor\",\"arguments\":{\"reason\":\"Klinik / murakkab savol\"}}\n```";
      return Promise.resolve({
        text,
        inputTokens: 25,
        outputTokens: 25,
        toolCalls: parseToolCallsFromModelText(text),
      });
    }

    const text =
      "Assalomu alaykum! Men ShifoAI — kabinet admin yordamchisiman. Qabul yozish, xizmatlar yoki bo'sh vaqtlar bo'yicha yordam beraman.";
    return Promise.resolve({ text, inputTokens: 20, outputTokens: 28, toolCalls: [] });
  }
}

type GeminiContentPart = {
  text?: string;
  thought?: boolean;
  functionCall?: { name: string; args?: Record<string, unknown> };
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
    const contents = request.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        tools: [{ functionDeclarations: geminiToolDeclarations }],
        generationConfig: {
          maxOutputTokens: request.maxOutputTokens ?? 1024,
          temperature: 0.4,
        },
      }),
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
          parts?: GeminiContentPart[];
        };
      }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };

    const parts = (data.candidates?.[0]?.content?.parts ?? []).filter((part) => part.thought !== true);
    const textParts = parts.map((p) => p.text).filter(Boolean).join("\n");
    const toolCalls: AiToolCall[] = parts
      .filter((p) => p.functionCall?.name)
      .map((p) => ({
        name: p.functionCall!.name as AiToolCall["name"],
        arguments: p.functionCall!.args ?? {},
      }));

    const text = textParts || (toolCalls.length ? "Tool chaqiruvi bajarilmoqda." : "");
    return {
      text,
      inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
      toolCalls: toolCalls.length ? toolCalls : parseToolCallsFromModelText(text),
    };
  }
}

export function createAiProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): AiProvider {
  const key = env["GEMINI_API_KEY"]?.trim();
  if (!key) {
    return new MockAiProvider();
  }
  return new GeminiAiProvider(key, env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL);
}

export { DENTAL_ADMIN_SYSTEM_PROMPT, buildUserTurn };
