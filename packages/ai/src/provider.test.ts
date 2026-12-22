import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_GEMINI_MODEL,
  GeminiAiProvider,
  createAiProviderFromEnv,
} from "./provider.js";

const API_KEY = "test-gemini-secret-key-do-not-leak";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubFetch(response: Response): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("GeminiAiProvider", () => {
  it("defaults to gemini-3.5-flash-lite and still honors GEMINI_MODEL", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-3.5-flash-lite");
    expect(createAiProviderFromEnv({ GEMINI_API_KEY: API_KEY }).model).toBe(
      "gemini-3.5-flash-lite",
    );
    expect(
      createAiProviderFromEnv({
        GEMINI_API_KEY: API_KEY,
        GEMINI_MODEL: "gemini-custom-override",
      }).model,
    ).toBe("gemini-custom-override");
  });

  it("skips thought parts and returns normal text plus functionCall parts", async () => {
    stubFetch(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: "Internal clinic reasoning that must stay hidden.", thought: true },
                  { text: "Xizmatlar ro'yxatini ko'rsataman." },
                  {
                    functionCall: {
                      name: "get_clinic_services",
                      args: {},
                    },
                  },
                ],
              },
            },
          ],
          usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 8 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const provider = new GeminiAiProvider(API_KEY, "gemini-3.5-flash-lite");
    const result = await provider.complete({
      messages: [{ role: "user", content: "Xizmatlar narxi qancha?" }],
    });

    expect(result.text).toBe("Xizmatlar ro'yxatini ko'rsataman.");
    expect(result.text).not.toContain("Internal clinic reasoning");
    expect(result.toolCalls).toEqual([{ name: "get_clinic_services", arguments: {} }]);
    expect(result.inputTokens).toBe(12);
    expect(result.outputTokens).toBe(8);
  });

  it("includes a sanitized Gemini error message without leaking the API key", async () => {
    stubFetch(
      new Response(
        JSON.stringify({
          error: {
            code: 400,
            message: `Invalid JSON payload received. Unknown name "additionalProperties" at 'tools[0].function_declarations[0].parameters': Cannot find field. key=${API_KEY} https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${API_KEY}`,
            status: "INVALID_ARGUMENT",
          },
        }),
        { status: 400, headers: { "content-type": "application/json" } },
      ),
    );

    const provider = new GeminiAiProvider(API_KEY);
    try {
      await provider.complete({ messages: [{ role: "user", content: "Salom" }] });
      throw new Error("expected GeminiAiProvider to reject");
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      const message = (error as Error).message;
      expect(message).not.toBe("expected GeminiAiProvider to reject");
      expect(message).toContain("Gemini API error 400");
      expect(message).toContain("INVALID_ARGUMENT");
      expect(message).toContain('Unknown name "additionalProperties"');
      expect(message).not.toContain(API_KEY);
      expect(message).not.toContain("generativelanguage.googleapis.com");
      expect(message).not.toContain("?key=");
    }
  });

  it("sends Gemini tool declarations without additionalProperties", async () => {
    const fetchMock = stubFetch(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: "Assalomu alaykum" }] } }],
          usageMetadata: { promptTokenCount: 4, candidatesTokenCount: 3 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const provider = new GeminiAiProvider(API_KEY);
    await provider.complete({ messages: [{ role: "user", content: "Salom" }] });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as {
      tools: Array<{ functionDeclarations: Array<{ parameters: Record<string, unknown> }> }>;
    };
    for (const declaration of body.tools[0]?.functionDeclarations ?? []) {
      expect(declaration.parameters).not.toHaveProperty("additionalProperties");
    }
    expect(JSON.stringify(body)).not.toContain("additionalProperties");
  });
});
