import { expect, it } from "vitest";
import { AiService } from "./ai.service.js";

it("starts without a configured model provider", () => {
  const service = new AiService();
  expect(service.llm.provider).toBe("unconfigured");
  expect(service.stt.provider).toBe("unconfigured");
});
