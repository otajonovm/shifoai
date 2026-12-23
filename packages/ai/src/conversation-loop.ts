import { fallbackAdminReply, handoffAdminReply } from "./prompt.js";
import type { AiProvider, LlmContentTurn, LlmGeminiPart } from "./provider.js";
import type { AiToolCall } from "./tools.js";

export const MAX_TOOL_ROUNDS = 4;
export interface ToolFunctionResponse {
  name: string;
  id?: string;
  response: Record<string, unknown>;
}

export interface ToolLoopResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  toolCalls: AiToolCall[];
  contents: LlmContentTurn[];
}

/** Strip Markdown that Instagram/plain-text DMs would show as raw punctuation. */
export function stripChatMarkdown(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```/g, "").trim())
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "");
}

export function sanitizePatientReply(text: string): string {
  return stripChatMarkdown(
    text
      .replace(/Tool chaqiruvi bajarilmoqda\.?/gi, "")
      .replace(/```json[\s\S]*?```/gi, "")
      .replace(/\n{3,}/g, "\n\n"),
  ).trim();
}

function modelTurnFromCompletion(params: {
  text: string;
  toolCalls: readonly AiToolCall[];
  modelContent?: LlmContentTurn;
}): LlmContentTurn {
  if (params.modelContent?.parts.length) {
    return {
      role: "model",
      parts: params.modelContent.parts.map((part) => ({ ...part })),
    };
  }

  const parts: LlmGeminiPart[] = [];
  if (params.text.trim()) parts.push({ text: params.text });
  for (const call of params.toolCalls) {
    parts.push({
      functionCall: {
        name: call.name,
        args: call.arguments,
        ...(call.id ? { id: call.id } : {}),
      },
      ...(call.thoughtSignature ? { thoughtSignature: call.thoughtSignature } : {}),
    });
  }
  return { role: "model", parts };
}

function functionResponseTurn(results: readonly ToolFunctionResponse[]): LlmContentTurn {
  return {
    role: "user",
    parts: results.map((result) => ({
      functionResponse: {
        name: result.name,
        response: result.response,
        ...(result.id ? { id: result.id } : {}),
      },
    })),
  };
}

/**
 * Multi-turn Gemini tool loop: functionCall → execute → functionResponse → model again.
 * Never returns developer fallback text or raw tool dumps to the patient.
 */
export async function runToolCallingLoop(params: {
  provider: AiProvider;
  systemPrompt: string;
  contents: readonly LlmContentTurn[];
  executeTools: (calls: AiToolCall[]) => Promise<ToolFunctionResponse[]>;
  language: "uz" | "ru";
  maxRounds?: number;
}): Promise<ToolLoopResult> {
  const maxRounds = params.maxRounds ?? MAX_TOOL_ROUNDS;
  const contents: LlmContentTurn[] = params.contents.map((turn) => ({
    role: turn.role,
    parts: turn.parts.map((part) => ({ ...part })),
  }));
  const toolCalls: AiToolCall[] = [];
  let inputTokens = 0;
  let outputTokens = 0;
  let handedOff = false;

  const complete = async (disableTools: boolean) => {
    const completion = await params.provider.complete({
      messages: [{ role: "system", content: params.systemPrompt }],
      contents,
      disableTools,
    });
    inputTokens += completion.inputTokens;
    outputTokens += completion.outputTokens;
    return completion;
  };

  for (let round = 0; round < maxRounds; round += 1) {
    const completion = await complete(false);
    const calls = completion.toolCalls ?? [];
    const text = sanitizePatientReply(completion.text);

    if (!calls.length) {
      return {
        text: text || (handedOff ? handoffAdminReply(params.language) : fallbackAdminReply(params.language)),
        inputTokens,
        outputTokens,
        toolCalls,
        contents,
      };
    }

    toolCalls.push(...calls);
    contents.push(
      modelTurnFromCompletion({
        text: completion.text,
        toolCalls: calls,
        modelContent: completion.modelContent,
      }),
    );

    const results = await params.executeTools(calls);
    if (results.some((result) => result.name === "handoff_to_doctor" && result.response["handedOff"] === true)) {
      handedOff = true;
    }
    contents.push(functionResponseTurn(results));
  }

  contents.push({
    role: "user",
    parts: [
      {
        text:
          params.language === "ru"
            ? "Инструменты больше не вызывай. Ответь пациенту коротко и естественно, опираясь только на уже полученные результаты."
            : "Endi tool chaqirma. Bemorga qisqa va tabiiy javob yoz — faqat allaqachon olingan natijalarga tayan.",
      },
    ],
  });

  const finalTurn = await complete(true);
  const finalText = sanitizePatientReply(finalTurn.text);
  return {
    text:
      finalText ||
      (handedOff ? handoffAdminReply(params.language) : fallbackAdminReply(params.language)),
    inputTokens,
    outputTokens,
    toolCalls,
    contents,
  };
}
