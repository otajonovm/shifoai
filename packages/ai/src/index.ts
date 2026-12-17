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
}

export interface LlmAdapter {
  readonly provider: string;
  complete(request: LlmCompletionRequest): Promise<LlmCompletion>;
}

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

export interface PiiMasker {
  mask(text: string): string;
}

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE = /\+[1-9]\d{7,14}\b/g;

export function maskPii(text: string): string {
  return text.replace(EMAIL, "[email]").replace(PHONE, "[phone]");
}

export class PatternPiiMasker implements PiiMasker {
  mask(text: string): string {
    return maskPii(text);
  }
}

export class UnconfiguredLlmAdapter implements LlmAdapter {
  readonly provider = "unconfigured";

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
