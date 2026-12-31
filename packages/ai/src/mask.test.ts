import { describe, expect, it, vi } from "vitest";
import {
  MockAiProvider,
  PatternPiiMasker,
  UnconfiguredLlmAdapter,
  UnconfiguredSttAdapter,
  createAiProviderFromEnv,
  detectEmergency,
  doctorBotTokenFromEnv,
  estimateCostUsd,
  evaluateAiGuard,
  formatDoctorAlert,
  maskPii,
  parseToolCallsFromModelText,
  sendDoctorTelegramMessage,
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
    expect(maskPii("Manzil: Chilonzor 12-uy").masked).toContain("[ADDRESS_");
    expect(unmaskPii(masked, tokens)).toContain("+998901112233");
    expect(new PatternPiiMasker().mask("patient@example.com").masked).toContain("[EMAIL_1]");
  });

  it("masks spaced, dashed, and parenthesized Uzbek phone numbers", () => {
    const samples = [
      "90 123 45 67",
      "+998 90 123-45-67",
      "(90) 1234567",
      "998 90 123 45 67",
      "90-123-45-67",
    ];
    for (const sample of samples) {
      const { masked, tokens } = maskPii(`Raqamim ${sample}`);
      expect(masked, sample).toContain("[PHONE_");
      expect(masked, sample).not.toContain("123");
      expect(unmaskPii(masked, tokens)).toContain(sample);
    }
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

  it("falls back to mock when GEMINI_API_KEY is absent outside production", () => {
    expect(createAiProviderFromEnv({}).provider).toBe("mock");
    expect(createAiProviderFromEnv({ NODE_ENV: "development" }).provider).toBe("mock");
  });

  it("fails closed in production when GEMINI_API_KEY is absent", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(createAiProviderFromEnv({ NODE_ENV: "production" }).provider).toBe("unconfigured");
    expect(JSON.stringify(error.mock.calls)).toContain("gemini_api_key_missing");
    expect(JSON.stringify(error.mock.calls)).not.toMatch(/AIza|secret/i);
    error.mockRestore();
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

describe("cost estimator + doctor alerts", () => {
  it("estimates Gemini USD cost and zeros mock", () => {
    expect(estimateCostUsd({ provider: "mock", promptTokens: 1000, completionTokens: 500 })).toBe(0);
    const cost = estimateCostUsd({
      provider: "gemini",
      promptTokens: 1_000_000,
      completionTokens: 1_000_000,
    });
    expect(cost).toBeGreaterThan(0.5);
  });

  it("formats emergency and booking alerts in Uzbek", () => {
    expect(
      formatDoctorAlert({
        eventType: "EMERGENCY_103",
        clinicName: "Nur Dental",
        patientLabel: "Aziz",
        detail: "nafas",
      }),
    ).toMatch(/103/);
    expect(
      formatDoctorAlert({
        eventType: "NEW_AI_BOOKING",
        clinicName: "Nur Dental",
        patientLabel: "Dilnoza",
        whenLabel: "18-dek 10:00",
        detail: "Plomba",
      }),
    ).toMatch(/qabul/);
  });

  it("enforces kill-switch and daily run limit", () => {
    expect(evaluateAiGuard({ aiEnabled: false, dailyAiRunLimit: 500, todayRunCount: 0 })).toEqual({
      allowed: false,
      reason: "AI_DISABLED",
      errorCode: "AI_DISABLED",
    });
    expect(evaluateAiGuard({ aiEnabled: true, dailyAiRunLimit: 2, todayRunCount: 2 })).toEqual({
      allowed: false,
      reason: "DAILY_LIMIT",
      errorCode: "DAILY_AI_RUN_LIMIT",
    });
    expect(evaluateAiGuard({ aiEnabled: true, dailyAiRunLimit: 2, todayRunCount: 1 }).allowed).toBe(
      true,
    );
  });

  it("skips doctor telegram when token or chat id is missing", async () => {
    expect(doctorBotTokenFromEnv({})).toBeNull();
    expect(doctorBotTokenFromEnv({ DOCTOR_BOT_TOKEN: "tok" })).toBe("tok");
    const skipped = await sendDoctorTelegramMessage({
      token: null,
      chatId: "1",
      text: "test",
    });
    expect(skipped.status).toBe("skipped");
  });
});
