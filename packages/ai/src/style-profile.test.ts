import { describe, expect, it } from "vitest";
import { MockAiProvider } from "./provider.js";
import {
  analyzeDoctorStyle,
  heuristicAnalyzeStyle,
  maskStyleSamples,
} from "./style-profile.js";
import { parseTelegramExportJson, splitPastedStyleSamples } from "./telegram-export.js";

const samples = [
  "Assalomu alaykum! Ertaga 10:00 bo'sh, yozib qo'yaymi?",
  "Xo'p, sizga eslatib qo'yaman.",
  "Bemalol yozing, ko'rib chiqaman.",
  "Rahmat, ko'rishguncha.",
  "Manzil: Chilonzor 12-uy. Telefon +998901112233",
];

describe("style analyzer", () => {
  it("masks PII before analysis and uses the mock heuristic", async () => {
    const masked = maskStyleSamples(samples, ["Dilnoza Karimova"]);
    expect(masked.join("\n")).not.toContain("+998901112233");
    expect(masked.join("\n")).toContain("[PHONE_1]");

    const result = await analyzeDoctorStyle({
      samples,
      provider: new MockAiProvider(),
    });
    expect(result.usedFallback).toBe(true);
    expect(result.profile.formality).toBe("siz");
    expect(result.profile.examples.length).toBeGreaterThan(0);
    expect(result.profile.examples.join("\n")).not.toContain("+998");
    expect(result.profile.toneSummary.length).toBeGreaterThan(10);
  });

  it("extracts greeting and language mix heuristically", () => {
    const profile = heuristicAnalyzeStyle([
      "Assalomu alaykum, sizga qulay vaqtni ayting.",
      "Здравствуйте, завтра есть свободное время.",
      "Salom, bemalol yozing.",
    ]);
    expect(profile.languageMix).toBe("mixed");
    expect(profile.greetingHabits.toLowerCase()).toMatch(/assalom|salom|здрав/);
  });
});

describe("telegram export parser", () => {
  it("reads a single-chat export and keeps only doctor messages", () => {
    const raw = JSON.stringify({
      name: "Dilnoza",
      type: "personal_chat",
      messages: [
        { type: "message", from: "Dilnoza Karimova", from_id: "user11", text: "Salom, plomba kerak" },
        { type: "message", from: "Aziz Rahimov", from_id: "user99", text: "Assalomu alaykum, ertaga 10:00 bo'sh." },
        { type: "message", from: "Aziz Rahimov", from_id: "user99", text: ["Xo'p, ", { type: "bold", text: "yozib qo'ydim" }] },
      ],
    });
    const parsed = parseTelegramExportJson(raw, { senderName: "Aziz Rahimov" });
    expect(parsed.samples).toEqual([
      "Assalomu alaykum, ertaga 10:00 bo'sh.",
      "Xo'p, yozib qo'ydim",
    ]);
  });

  it("reads a multi-chat export via personal_information", () => {
    const raw = JSON.stringify({
      personal_information: { first_name: "Aziz", last_name: "Rahimov", user_id: 99 },
      chats: {
        list: [
          {
            name: "Dilnoza",
            messages: [
              { type: "message", from: "Dilnoza", from_id: "user11", text: "Narxi qancha?" },
              { type: "message", from: "Aziz Rahimov", from_id: "user99", text: "Assalomu alaykum, hozir tekshiraman." },
            ],
          },
        ],
      },
    });
    const parsed = parseTelegramExportJson(raw);
    expect(parsed.samples).toEqual(["Assalomu alaykum, hozir tekshiraman."]);
    expect(parsed.ownerName).toBe("Aziz Rahimov");
  });

  it("splits pasted replies", () => {
    expect(splitPastedStyleSamples("Salom\n\nXo'p, yozdim\n- Bemalol")).toEqual([
      "Salom",
      "Xo'p, yozdim",
      "Bemalol",
    ]);
  });
});
