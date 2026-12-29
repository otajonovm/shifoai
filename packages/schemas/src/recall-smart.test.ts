import { describe, expect, it } from "vitest";
import {
  recallTaskCreateSchema,
  recallPreferencesSchema,
  slotOfferAcceptSchema,
  waitlistCreateSchema,
  smartCalendarStatsSchema,
} from "./recall-smart.js";

describe("Recall and Smart Calendar schemas", () => {
  it("validates recall task creation and consent", () => {
    expect(recallTaskCreateSchema.parse({
      patientId: "patient-1",
      reason: "overdue_control",
    }).reason).toBe("overdue_control");
    expect(recallPreferencesSchema.parse({
      allowedChannels: ["telegram"],
      consentRecall: true,
      consentSmartFill: false,
    }).consentRecall).toBe(true);
  });

  it("rejects contact hours outside a real clock", () => {
    expect(() => waitlistCreateSchema.parse({
      patientId: "patient-1",
      durationMinutes: 30,
      preferredTimeFrom: "24:00",
      preferredTimeTo: "18:00",
      availableFrom: "2026-12-27T09:00:00.000Z",
      availableUntil: "2027-01-27T18:00:00.000Z",
    })).toThrow();
  });

  it("requires a sufficiently strong slot offer token", () => {
    expect(() => slotOfferAcceptSchema.parse({ token: "short" })).toThrow();
  });

  it("validates waitlist windows and safe stats division inputs", () => {
    expect(waitlistCreateSchema.parse({
      patientId: "patient-1",
      durationMinutes: 30,
      preferredTimeFrom: "09:00",
      preferredTimeTo: "18:00",
      availableFrom: "2026-12-27T09:00:00.000Z",
      availableUntil: "2027-01-27T18:00:00.000Z",
    }).priority).toBe(0);
    expect(smartCalendarStatsSchema.parse({
      availableSlots: 0,
      filledSlots: 0,
      unfilledSlots: 0,
      offersSent: 0,
      acceptedPercent: 0,
      declinedPercent: 0,
      averageAcceptanceMinutes: 0,
      realizedRevenueUzs: 0,
    }).offersSent).toBe(0);
  });
});
