import { describe, expect, it } from "vitest";
import {
  digestClaimKey,
  formatEveningDigest,
  formatMorningDigest,
  shouldSendDigest,
} from "./doctor-digest.js";

describe("doctor digests", () => {
  it("formats an empty morning schedule in Uzbek", () => {
    const text = formatMorningDigest({ dateYmd: "2026-12-25", appointments: [] });
    expect(text).toContain("Bugun hali qabullar yozilmagan");
    expect(text).not.toMatch(/\+998/);
  });

  it("lists today's first appointment and the short schedule", () => {
    const text = formatMorningDigest({
      dateYmd: "2026-12-25",
      appointments: [
        {
          startsAt: new Date("2026-12-25T04:00:00.000Z"),
          patientName: "Alisher Karimov",
          serviceName: "Plomba",
        },
      ],
    });
    expect(text).toContain("1 ta qabul");
    expect(text).toContain("Alisher Karimov");
    expect(text).toContain("Plomba");
  });

  it("formats the evening cashbox summary", () => {
    const text = formatEveningDigest({
      dateYmd: "2026-12-25",
      completed: 4,
      noShow: 1,
      cancelled: 0,
      paidUzs: 1_200_000,
      debtUzs: 150_000,
      tomorrowCount: 3,
    });
    expect(text).toContain("Kassa:");
    expect(text).toContain("1 200 000 so'm");
    expect(text).toContain("Qarz:");
    expect(text).toContain("Ertangi qabullar: 3");
  });

  it("builds a per-day idempotency key and matches digest clock times", () => {
    expect(
      digestClaimKey({
        clinicId: "clinic01nur",
        userId: "user01aziz",
        digestType: "morning",
        tashkentDate: "2026-12-25",
      }),
    ).toBe("clinic01nur:user01aziz:morning:2026-12-25");
    expect(
      shouldSendDigest({
        digestType: "morning",
        enabled: true,
        scheduledHm: "08:30",
        nowHm: "08:30",
      }),
    ).toBe(true);
    expect(
      shouldSendDigest({
        digestType: "evening",
        enabled: false,
        scheduledHm: "20:30",
        nowHm: "20:30",
      }),
    ).toBe(false);
  });
});
