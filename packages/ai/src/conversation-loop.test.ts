import { describe, expect, it } from "vitest";
import { runToolCallingLoop, sanitizePatientReply, stripChatMarkdown } from "./conversation-loop.js";
import type { AiProvider, LlmCompletion, LlmCompletionRequest, LlmContentTurn } from "./provider.js";

function fakeProvider(
  handler: (request: LlmCompletionRequest, callIndex: number) => LlmCompletion,
): AiProvider & { requests: LlmCompletionRequest[] } {
  const requests: LlmCompletionRequest[] = [];
  return {
    provider: "fake",
    model: "fake",
    requests,
    async complete(request) {
      requests.push(request);
      return handler(request, requests.length - 1);
    },
  };
}

describe("runToolCallingLoop", () => {
  it("executes a functionCall, returns functionResponse, and uses the natural reply", async () => {
    const provider = fakeProvider((_request, index) => {
      if (index === 0) {
        return {
          text: "Tool chaqiruvi bajarilmoqda.",
          inputTokens: 10,
          outputTokens: 4,
          toolCalls: [{ name: "get_clinic_services", arguments: {} }],
          modelContent: {
            role: "model",
            parts: [{ functionCall: { name: "get_clinic_services", args: {} } }],
          },
        };
      }
      return {
        text: "Plomba 45 daqiqa davom etadi va 250 000 so'm. Qaysi kun sizga qulay?",
        inputTokens: 16,
        outputTokens: 18,
        toolCalls: [],
      };
    });

    const executed: string[] = [];
    const result = await runToolCallingLoop({
      provider,
      systemPrompt: "admin",
      contents: [{ role: "user", parts: [{ text: "Tishimni plomba qilmoqchiman" }] }],
      language: "uz",
      executeTools: async (calls) => {
        executed.push(...calls.map((call) => call.name));
        return [
          {
            name: "get_clinic_services",
            response: {
              services: [{ id: "svc_plomba", name: "Plomba", durationMinutes: 45, priceUzs: 250000 }],
            },
          },
        ];
      },
    });

    expect(executed).toEqual(["get_clinic_services"]);
    expect(result.text).toBe(
      "Plomba 45 daqiqa davom etadi va 250 000 so'm. Qaysi kun sizga qulay?",
    );
    expect(result.text).not.toContain("Tool chaqiruvi bajarilmoqda");
    expect(result.inputTokens).toBe(26);
    expect(result.outputTokens).toBe(22);
    expect(provider.requests).toHaveLength(2);
    const secondContents = provider.requests[1]?.contents as LlmContentTurn[];
    expect(secondContents[1]?.role).toBe("model");
    expect(secondContents[2]?.parts[0]).toMatchObject({
      functionResponse: { name: "get_clinic_services" },
    });
  });

  it("chains get_clinic_services then check_available_slots before the patient reply", async () => {
    const provider = fakeProvider((_request, index) => {
      if (index === 0) {
        return {
          text: "",
          inputTokens: 8,
          outputTokens: 3,
          toolCalls: [{ name: "get_clinic_services", arguments: {} }],
          modelContent: {
            role: "model",
            parts: [
              {
                functionCall: { name: "get_clinic_services", args: {} },
                thoughtSignature: "sig-services",
              },
            ],
          },
        };
      }
      if (index === 1) {
        return {
          text: "",
          inputTokens: 11,
          outputTokens: 3,
          toolCalls: [
            {
              name: "check_available_slots",
              arguments: { date: "2026-12-22", serviceId: "svc_implant" },
            },
          ],
          modelContent: {
            role: "model",
            parts: [
              {
                functionCall: {
                  name: "check_available_slots",
                  args: { date: "2026-12-22", serviceId: "svc_implant" },
                },
                thoughtSignature: "sig-slots",
              },
            ],
          },
        };
      }
      return {
        text: "Implant avval konsultatsiyadan boshlanadi. Bugun 16:00 bo'sh — yozib qo'yaymi?",
        inputTokens: 14,
        outputTokens: 16,
        toolCalls: [],
      };
    });

    const executed: string[] = [];
    const result = await runToolCallingLoop({
      provider,
      systemPrompt: "admin",
      contents: [{ role: "user", parts: [{ text: "Implantatsiya qilishimiz kerak" }] }],
      language: "uz",
      executeTools: async (calls) => {
        executed.push(...calls.map((call) => call.name));
        if (calls[0]?.name === "get_clinic_services") {
          return [
            {
              name: "get_clinic_services",
              response: { services: [{ id: "svc_implant", name: "Implant konsultatsiya" }] },
            },
          ];
        }
        return [
          {
            name: "check_available_slots",
            response: { ok: true, slots: [{ startAt: "2026-12-22T11:00:00.000Z", localTime: "16:00" }] },
          },
        ];
      },
    });

    expect(executed).toEqual(["get_clinic_services", "check_available_slots"]);
    expect(result.text).toContain("Implant avval konsultatsiyadan boshlanadi");
    expect(result.toolCalls.map((call) => call.name)).toEqual([
      "get_clinic_services",
      "check_available_slots",
    ]);
    expect(result.inputTokens).toBe(33);
    expect(result.outputTokens).toBe(22);

    const second = provider.requests[1]?.contents as LlmContentTurn[];
    expect(second[1]?.parts[0]).toMatchObject({ thoughtSignature: "sig-services" });
    const third = provider.requests[2]?.contents as LlmContentTurn[];
    expect(third[3]?.parts[0]).toMatchObject({ thoughtSignature: "sig-slots" });
  });

  it("asks for a text-only turn after max tool rounds and never leaks the developer fallback", async () => {
    const provider = fakeProvider((request) => {
      if (request.disableTools) {
        return {
          text: "Bugun 20:00 ish vaqtidan tashqarida. Ertaga 10:00 bo'sh.",
          inputTokens: 9,
          outputTokens: 11,
          toolCalls: [],
        };
      }
      return {
        text: "Tool chaqiruvi bajarilmoqda.",
        inputTokens: 5,
        outputTokens: 2,
        toolCalls: [{ name: "check_available_slots", arguments: { date: "2026-12-22", serviceId: "svc" } }],
        modelContent: {
          role: "model",
          parts: [
            {
              functionCall: {
                name: "check_available_slots",
                args: { date: "2026-12-22", serviceId: "svc" },
              },
            },
          ],
        },
      };
    });

    const result = await runToolCallingLoop({
      provider,
      systemPrompt: "admin",
      contents: [{ role: "user", parts: [{ text: "Qabulga yozib qo'y meni bugun 20:00 ga" }] }],
      language: "uz",
      maxRounds: 2,
      executeTools: async () => [
        { name: "check_available_slots", response: { ok: true, slots: [] } },
      ],
    });

    expect(result.text).toBe("Bugun 20:00 ish vaqtidan tashqarida. Ertaga 10:00 bo'sh.");
    expect(result.text).not.toMatch(/Tool chaqiruvi/);
    expect(provider.requests.at(-1)?.disableTools).toBe(true);
    expect(result.inputTokens).toBe(19);
    expect(result.outputTokens).toBe(15);
  });
});

describe("plain-text reply sanitizer", () => {
  it("strips Markdown wrappers while keeping punctuation and times", () => {
    expect(stripChatMarkdown("*Konsultatsiya* 150 000 so'm.")).toBe("Konsultatsiya 150 000 so'm.");
    expect(stripChatMarkdown("**Plomba** va __tozalash__")).toBe("Plomba va tozalash");
    expect(stripChatMarkdown("# Xizmatlar\nErtaga 09:50 bo'sh.")).toBe("Xizmatlar\nErtaga 09:50 bo'sh.");
    expect(sanitizePatientReply("Tool chaqiruvi bajarilmoqda.\n\n*Konsultatsiya*")).toBe(
      "Konsultatsiya",
    );
  });
});
