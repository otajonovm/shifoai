import { describe, expect, it } from "vitest";
import {
  doctorBotDeepLink,
  generateDoctorBotLinkToken,
  hashDoctorBotLinkToken,
  isDoctorBotLinkTokenExpired,
  isWellFormedDoctorBotLinkToken,
} from "./telegram-link.js";

describe("doctor bot link tokens", () => {
  it("generates a Telegram-safe token and hashes it", () => {
    const token = generateDoctorBotLinkToken();
    expect(isWellFormedDoctorBotLinkToken(token)).toBe(true);
    expect(token.length).toBeLessThanOrEqual(64);
    expect(hashDoctorBotLinkToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashDoctorBotLinkToken(token)).not.toBe(token);
  });

  it("rejects expired, tampered, and malformed tokens", () => {
    const token = generateDoctorBotLinkToken();
    const hash = hashDoctorBotLinkToken(token);
    expect(hashDoctorBotLinkToken(`${token}x`)).not.toBe(hash);
    expect(isWellFormedDoctorBotLinkToken("bad token!")).toBe(false);
    expect(isDoctorBotLinkTokenExpired(new Date(Date.now() - 1000))).toBe(true);
    expect(isDoctorBotLinkTokenExpired(new Date(Date.now() + 60_000))).toBe(false);
    expect(doctorBotDeepLink("ShifoDoctorBot", token)).toBe(
      `https://t.me/ShifoDoctorBot?start=${token}`,
    );
  });
});
