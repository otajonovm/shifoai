import { describe, expect, it } from "vitest";
import { doctorBotSecretsEqual } from "./doctor-bot-secret.js";

describe("doctorBotSecretsEqual", () => {
  it("allows requests when no secret is configured", () => {
    expect(doctorBotSecretsEqual(undefined, null)).toBe(true);
  });

  it("requires a constant-time match when a secret is configured", () => {
    expect(doctorBotSecretsEqual("abc", "abc")).toBe(true);
    expect(doctorBotSecretsEqual("abc", "abd")).toBe(false);
    expect(doctorBotSecretsEqual(undefined, "abc")).toBe(false);
    expect(doctorBotSecretsEqual("ab", "abc")).toBe(false);
  });
});
