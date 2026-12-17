import { expect, it } from "vitest";
import { AiService } from "./ai.service.js";

it("falls back to mock provider when Gemini is not configured", () => {
  const service = new AiService();
  expect(service.llm.provider).toBe("mock");
  expect(service.stt.provider).toBe("unconfigured");
});
