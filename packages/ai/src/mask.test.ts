import { describe, expect, it } from "vitest";
import { PatternPiiMasker, UnconfiguredLlmAdapter, UnconfiguredSttAdapter, maskPii } from "./index.js";

describe("PII masking", () => {
  it("replaces emails and phone numbers", () => {
    const masked = maskPii("Yozing: patient@example.com yoki +998901112233");
    expect(masked).toBe("Yozing: [email] yoki [phone]");
    expect(masked).not.toContain("example.com");
    expect(masked).not.toContain("+998");
    expect(new PatternPiiMasker().mask("patient@example.com")).toBe("[email]");
  });
});

describe("unconfigured adapters", () => {
  it("refuses to call a provider", async () => {
    const llm = new UnconfiguredLlmAdapter();
    const stt = new UnconfiguredSttAdapter();
    await expect(llm.complete({ messages: [] })).rejects.toThrow("LLM adapter is not configured");
    await expect(stt.transcribe({ audio: new Uint8Array(), mimeType: "audio/ogg" })).rejects.toThrow(
      "STT adapter is not configured",
    );
  });
});
