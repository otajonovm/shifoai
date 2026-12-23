import { describe, expect, it } from "vitest";
import { buildMaskedHistoryContents } from "./history.js";
import {
  buildDentalAdminSystemPrompt,
  formatClinicClock,
} from "./prompt.js";
import { MockAiProvider } from "./provider.js";

describe("clinic clock + administrator prompt", () => {
  it("formats Asia/Tashkent date, weekday and time", () => {
    const clock = formatClinicClock(new Date("2026-12-22T10:15:00.000Z"), "Asia/Tashkent");
    expect(clock.date).toBe("2026-12-22");
    expect(clock.time).toBe("15:15");
    expect(clock.weekdayUz).toBe("Seshanba");
    expect(clock.tomorrowDate).toBe("2026-12-23");
    expect(clock.timeZone).toBe("Asia/Tashkent");
  });

  it("includes Tashkent clock, services and working hours in the system prompt", () => {
    const prompt = buildDentalAdminSystemPrompt({
      clinicName: "Nur Dental",
      doctorName: "Dr. Aziz",
      address: "Toshkent, Chilonzor",
      timezone: "Asia/Tashkent",
      now: new Date("2026-12-22T10:15:00.000Z"),
      within24h: true,
      services: [
        { id: "svc_plomba", name: "Plomba", durationMinutes: 45, priceUzs: 250_000 },
        {
          id: "svc_implant",
          name: "Implant konsultatsiya",
          durationMinutes: 30,
          priceUzs: 150_000,
        },
      ],
      workingHours: [
        {
          weekday: 2,
          isOpen: true,
          startTime: "09:00",
          endTime: "18:00",
          breaks: [{ start: "13:00", end: "14:00" }],
        },
        { weekday: 7, isOpen: false, startTime: null, endTime: null, breaks: [] },
      ],
    });

    expect(prompt).toContain("Hozir: 2026-12-22 (Seshanba");
    expect(prompt).toContain("soat 15:15");
    expect(prompt).toContain("id=svc_plomba | Plomba | 45 daqiqa");
    expect(prompt).toContain("Implant konsultatsiya");
    expect(prompt).toContain("Seshanba: 09:00–18:00");
    expect(prompt).toContain("Yakshanba: yopiq");
    expect(prompt).toContain("Toshkent, Chilonzor");
    expect(prompt).toMatch(/iliq/i);
    expect(prompt).toContain("xom JSON");
    expect(prompt).toContain("Markdown ISHLATMANG");
    expect(prompt).toContain("1–2 qisqa gap");
    expect(prompt).toContain("boshqa vaqtga o'zingiz yozmang");
    expect(prompt).toContain("+998 90 123 45 67");
  });

  it("injects an enabled style profile and keeps safety guardrails", () => {
    const prompt = buildDentalAdminSystemPrompt({
      clinicName: "Nur Dental",
      doctorName: "Dr. Aziz",
      within24h: true,
      services: [],
      workingHours: [],
      style: {
        enabled: true,
        customNotes: "Har doim Assalomu alaykum deb boshlang.",
        profile: {
          greetingHabits: "Assalomu alaykum bilan boshlaydi",
          formality: "siz",
          averageMessageLength: "short",
          emojiUsage: "rare",
          languageMix: "uz",
          signaturePhrases: ["bemalol yozing"],
          closingStyle: "Kuting, tekshiraman",
          toneSummary: "Iliq, sizlab, qisqa",
          examples: ["Assalomu alaykum, bemalol yozing."],
        },
      },
    });
    expect(prompt).toContain("Shifokor uslubi");
    expect(prompt).toContain("Iliq, sizlab, qisqa");
    expect(prompt).toContain("Har doim Assalomu alaykum deb boshlang.");
    expect(prompt).toContain("handoff_to_doctor");
    expect(prompt).toContain("103");
    expect(prompt).toMatch(/tashxis/i);
  });

  it("does not inject a disabled style profile", () => {
    const prompt = buildDentalAdminSystemPrompt({
      clinicName: "Nur Dental",
      doctorName: "Dr. Aziz",
      within24h: true,
      services: [],
      workingHours: [],
      style: {
        enabled: false,
        profile: {
          greetingHabits: "Salom",
          formality: "sen",
          averageMessageLength: "short",
          emojiUsage: "none",
          languageMix: "uz",
          signaturePhrases: [],
          closingStyle: "ok",
          toneSummary: "MAXFIY_USLUB",
          examples: [],
        },
      },
    });
    expect(prompt).not.toContain("MAXFIY_USLUB");
  });
});

describe("masked conversation history", () => {
  it("builds user/model turns and masks phones and known names", () => {
    const history = buildMaskedHistoryContents(
      [
        { senderType: "patient", body: "Men Dilnoza Karimova, +998901112233" },
        { senderType: "ai", body: "Tool chaqiruvi bajarilmoqda.\n\nQabulga yozib qo'yaymi?" },
        { senderType: "patient", body: "Ha, ertaga 10:00" },
      ],
      ["Dilnoza Karimova"],
    );

    expect(history.contents.map((turn) => turn.role)).toEqual(["user", "model", "user"]);
    expect(history.contents[0]?.parts[0]?.text).toContain("[PATIENT_NAME]");
    expect(history.contents[0]?.parts[0]?.text).toContain("[PHONE_1]");
    expect(history.contents[0]?.parts[0]?.text).not.toContain("+998");
    expect(history.contents[1]?.parts[0]?.text).toBe("Qabulga yozib qo'yaymi?");
    expect(history.tokens["[PHONE_1]"]).toBe("+998901112233");
  });
});

describe("mock provider tool follow-up", () => {
  it("returns a natural reply after functionResponse instead of another tool dump", async () => {
    const mock = new MockAiProvider();
    const first = await mock.complete({
      messages: [{ role: "user", content: "Xizmatlar narxi qancha?" }],
    });
    expect(first.toolCalls?.[0]?.name).toBe("get_clinic_services");

    const second = await mock.complete({
      messages: [{ role: "system", content: "admin" }],
      contents: [
        { role: "user", parts: [{ text: "Xizmatlar narxi qancha?" }] },
        {
          role: "model",
          parts: [{ functionCall: { name: "get_clinic_services", args: {} } }],
        },
        {
          role: "user",
          parts: [
            {
              functionResponse: {
                name: "get_clinic_services",
                response: { services: [{ name: "Plomba" }] },
              },
            },
          ],
        },
      ],
    });

    expect(second.toolCalls ?? []).toEqual([]);
    expect(second.text).not.toContain("Tool chaqiruvi bajarilmoqda");
    expect(second.text.length).toBeGreaterThan(10);
  });
});
