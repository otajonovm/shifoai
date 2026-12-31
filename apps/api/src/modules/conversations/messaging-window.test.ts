import { describe, expect, it } from "vitest";
import { within24h } from "./messaging-window.js";

describe("within24h", () => {
  const now = new Date("2026-12-31T12:00:00.000Z");

  it("is closed when there is no inbound patient message", () => {
    expect(within24h(null, now)).toBe(false);
  });

  it("is open when the last inbound message is inside 24 hours", () => {
    expect(within24h(new Date("2026-12-31T11:00:00.000Z"), now)).toBe(true);
    expect(within24h(new Date("2026-12-30T12:00:00.000Z"), now)).toBe(true);
  });

  it("is closed when the last inbound message is older than 24 hours", () => {
    expect(within24h(new Date("2026-12-30T11:59:59.000Z"), now)).toBe(false);
  });

  it("does not treat the current clock as the last inbound timestamp", () => {
    expect(within24h(now, now)).toBe(true);
    expect(within24h(new Date("2026-12-29T12:00:00.000Z"), now)).toBe(false);
  });
});
