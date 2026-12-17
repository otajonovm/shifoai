import { describe, expect, it } from "vitest";
import {
  MockAiProvider,
  PatternPiiMasker,
  UnconfiguredLlmAdapter,
  UnconfiguredSttAdapter,
  createAiProviderFromEnv,
  detectEmergency,
  maskPii,
  parseToolCallsFromModelText,
  unmaskPii,
} from "./index.js";

describe("PII masking", () => {
  it("replaces emails, phones, passport and known names with reversible tokens", () => {
    const { masked, tokens } = maskPii(
      "Yozing: patient@example.com yoki +998901112233, passport AA1234567. Dilnoza Karimova",
      ["Dilnoza Karimova"],
    );
    expect(masked).toContain("[EMAIL_1]");
    expect(masked).toContain("[PHONE_1]");
    expect(masked).toContain("[PASSPORT_1]");
    expect(masked).toContain("[PATIENT_NAME]");
    expect(masked).not.toContain("example.com");
    expect(masked).not.toContain("+998");
    expect(masked).not.toContain("Dilnoza");
    expect(unmaskPii(masked, tokens)).toContain("+998901112233");
    expect(new PatternPiiMasker().mask("patient@example.com").masked).toContain("[EMAIL_1]");
  });
});

describe("emergency 103 detector", () => {
  it("flags severe swelling / breathing and instructs 103", () => {
    const hit = detectEmergency("Yuzim qattiq shishib, nafas olish qiyin");
    expect(hit.isEmergency).toBe(true);
    expect(hit.replyUz).toMatch(/103/);
  });

  it("ignores routine booking text", () => {
    expect(detectEmergency("Ertaga plomba uchun qabul kerak").isEmergency).toBe(false);
  });
});

describe("tool parsing + mock provider", () => {
  it("parses tool JSON from model text", () => {
    const calls = parseToolCallsFromModelText(
      'ok\n```json\n{"tool":"handoff_to_doctor","arguments":{"reason":"narx"}}\n```',
    );
    expect(calls).toEqual([{ name: "handoff_to_doctor", arguments: { reason: "narx" } }]);
  });

  it("mock provider returns booking tool intent", async () => {
    const mock = new MockAiProvider();
    const result = await mock.complete({
      messages: [{ role: "user", content: "Ertaga bo'sh slot bormi?" }],
    });
    expect(result.toolCalls?.[0]?.name).toBe("check_available_slots");
  });

  it("falls back to mock when GEMINI_API_KEY is absent", () => {
    expect(createAiProviderFromEnv({}).provider).toBe("mock");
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
