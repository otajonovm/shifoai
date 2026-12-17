/** Gemini 2.5 Flash list pricing (USD per 1M tokens). Override via env if needed. */
export const GEMINI_FLASH_PRICING = {
  inputPerMillionUsd: Number(process.env["GEMINI_INPUT_USD_PER_M"] ?? "0.15"),
  outputPerMillionUsd: Number(process.env["GEMINI_OUTPUT_USD_PER_M"] ?? "0.60"),
} as const;

export function estimateCostUsd(params: {
  provider: string;
  promptTokens: number;
  completionTokens: number;
}): number {
  if (params.provider === "mock" || params.provider === "unconfigured") {
    return 0;
  }
  const input =
    (Math.max(0, params.promptTokens) / 1_000_000) * GEMINI_FLASH_PRICING.inputPerMillionUsd;
  const output =
    (Math.max(0, params.completionTokens) / 1_000_000) * GEMINI_FLASH_PRICING.outputPerMillionUsd;
  return Math.round((input + output) * 1_000_000) / 1_000_000;
}
