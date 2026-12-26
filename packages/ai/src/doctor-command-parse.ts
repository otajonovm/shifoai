import {
  type DoctorCommandClarification,
  doctorCommandParseSchema,
  type DoctorCommandParse,
} from "@shifoai/schemas";
import { DEFAULT_GEMINI_MODEL } from "./provider.js";
import { formatClinicClock } from "./prompt.js";
import { detectDoctorLanguage } from "./doctor-command-copy.js";

const GEMINI_ERROR_SUMMARY_MAX = 180;

export interface DoctorCommandClinicContext {
  clinicName: string;
  now?: Date;
  services: Array<{ id: string; name: string; durationMinutes: number }>;
}

export interface DoctorCommandParseInput {
  text?: string;
  audio?: { bytes: Uint8Array; mimeType: string };
  continuation?: DoctorCommandClarification;
  clinic: DoctorCommandClinicContext;
  fetchFn?: typeof fetch;
  apiKey?: string | null;
  model?: string;
}

export type DoctorCommandParser = (
  input: DoctorCommandParseInput,
) => Promise<DoctorCommandParse>;

function sanitizeGeminiErrorText(value: string, apiKey: string): string {
  let text = value.replace(/\s+/g, " ").trim();
  if (apiKey) text = text.split(apiKey).join("[redacted]");
  text = text.replace(/([?&]key=)[^&\s]+/gi, "$1[redacted]");
  text = text.replace(/https?:\/\/[^\s]+/gi, "[redacted-url]");
  if (text.length > GEMINI_ERROR_SUMMARY_MAX) {
    text = `${text.slice(0, GEMINI_ERROR_SUMMARY_MAX - 1)}…`;
  }
  return text;
}

function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}

export function buildDoctorCommandSystemPrompt(clinic: DoctorCommandClinicContext): string {
  const clock = formatClinicClock(clinic.now ?? new Date(), "Asia/Tashkent");
  const services = clinic.services.length
    ? clinic.services
        .map((service) => `- ${service.name} (${service.durationMinutes} daqiqa)`)
        .join("\n")
    : "- xizmatlar kiritilmagan";
  return [
    "Siz ShifoAI shifokor yordamchisisiz. Yakka stomatolog Telegram orqali ovoz yoki matn bilan kabinetni boshqaradi.",
    "Vazifa: ovozni transkripsiya qiling (agar audio bo'lsa) va bitta JSON qaytaring. Markdown yozmang.",
    "Shifokor buyruqni odatiy, erkin gap bilan aytishi mumkin; qat'iy shablon talab qilmang. Bir gapdan ism, sana, vaqt, xizmat, to'lov va izohni ajrating.",
    "Til: o'zbek lotin, o'zbek kirill yoki rus. language maydoni uz yoki ru bo'lsin.",
    "Sana va vaqtni faqat Asia/Tashkent (UTC+5) bo'yicha yeching.",
    `Hozir: ${clock.date} (${clock.weekdayUz} / ${clock.weekdayRu}), soat ${clock.time}.`,
    `Bugun: ${clock.date}. Ertaga: ${clock.tomorrowDate}. Indinga: keyingi kun ertadan keyin.`,
    "bugun/сегодня = bugungi sana. ertaga/завтра = ertangi sana. indinga = ertadan keyingi kun.",
    "soat 3 da / в 3 часа kabi iboralarni HH:mm ga aylantiring. Klinika odatda kunduzi ishlaydi; 3 deyilsa 15:00, 9 deyilsa 09:00.",
    "Majburiy maydon yetishmasa (masalan yozish uchun sana yoki vaqt), intentni saqlang va missing massiviga yozing. Vaqtni o'ylab topmang.",
    "Agar oldingi buyruq konteksti berilgan bo'lsa, yangi xabar yetishmayotgan ma'lumotga javob bo'lishi mumkin. Bunday paytda intentni o'zgartirmang, faqat yangi xabarda aytilgan maydonlarni qaytaring va continuesPrevious=true deb belgilang. Oldingi qiymatlarni tizim o'zi saqlaydi; ularni taxmin qilmang. Faqat foydalanuvchi aniq yangi topshiriq boshlasa continuesPrevious=false bo'lsin.",
    "Bemorni ism, familiya yoki telefon orqali aniqlash mumkin. Ism/telefon noaniq bo'lsa, taxmin qilmang; missing ichida patientName yoki query qoldiring.",
    "Bitta xabarda bir necha ketma-ket o'zgarish so'ralsa (masalan, bemor yaratish, qabul yozish va qabulni yakunlash), ularni bitta amal deb talqin qilmang. Qaysi qadamni bajarishni aniqlashtiring; hech bir mutatsiyani o'zingizcha o'tkazib yubormang.",
    "JSON schema:",
    '{ "language":"uz"|"ru", "transcript":"...", "intent":"...", "continuesPrevious":true|false, "missing":[], "reply":"", "args":{ "date":"YYYY-MM-DD", "dateTo":"YYYY-MM-DD", "time":"HH:mm", "newDate":"YYYY-MM-DD", "newTime":"HH:mm", "patientName":"", "phone":"", "serviceName":"", "durationMinutes":30, "notes":"", "status":"scheduled|confirmed|completed|cancelled|no_show", "query":"", "paidAmountUzs":450000, "debtAmountUzs":150000, "settleAmountUzs":150000, "clinicalNote":"", "period":"today|week|month" } }',
    "intent qiymatlari: schedule_lookup, free_slots, patient_search, conversations, daily_summary, create_appointment, reschedule_appointment, cancel_appointment, update_appointment_status, upsert_patient, pause_ai, resume_ai, complete_visit, settle_debt, revenue_report, debtors_list, clarify, unknown.",
    "Read-only: schedule_lookup, free_slots, patient_search, conversations, daily_summary, revenue_report, debtors_list.",
    "Mutating: create_appointment, reschedule_appointment, cancel_appointment, update_appointment_status, upsert_patient, pause_ai, resume_ai, complete_visit, settle_debt.",
    "Pul: 450 ming = 450000, 1.2 million / 1.5 mln = 1200000 / 1500000, 450 000 = 450000. paidAmountUzs to'langan, debtAmountUzs qolgan qarz.",
    "complete_visit: qabul tugadi, to'lov va izoh. settle_debt: qarzni to'lash. revenue_report: kassa/tushum. debtors_list: qarzdorlar.",
    "Narx va to'lovni aralashtirmang: '400 ming so'mlik plomba qildim' xizmat narxi, bu pul olindi degani emas. paidAmountUzs faqat bemor to'lagani aniq aytilganda; debtAmountUzs faqat qarz aniq aytilganda berilsin. Ulardan biri noma'lum bo'lsa, missing ga yozing.",
    "period: bugun/сегодня=today, shu hafta=week, shu oy/oylik=month.",
    "status: tasdiqla/подтверди -> confirmed; keldi/пришёл -> completed; kelmadi/не пришёл -> no_show; bekor/отмени -> cancelled.",
    "Klinika xizmatlari:",
    services,
    `Klinika: ${clinic.clinicName}`,
  ].join("\n");
}

export async function parseDoctorCommandWithGemini(
  input: DoctorCommandParseInput,
): Promise<DoctorCommandParse> {
  const apiKey = (input.apiKey ?? process.env["GEMINI_API_KEY"] ?? "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }
  const model = input.model?.trim() || process.env["GEMINI_MODEL"]?.trim() || DEFAULT_GEMINI_MODEL;
  const fetchFn = input.fetchFn ?? fetch;
  const userText = input.text?.trim() ?? "";
  const parts: Array<Record<string, unknown>> = [
    {
      text: input.continuation
        ? [
            "Oldingi buyruq konteksti (agar yangi xabar javob bo'lsa, uni davom ettiring):",
            JSON.stringify(input.continuation),
            userText ? `Yangi xabar:\n${userText}` : "Yangi xabar ovozli; audioni transkripsiya qiling.",
          ].join("\n")
        : userText
          ? `Shifokor matni:\n${userText}`
          : "Shifokor ovozli xabar yubordi. Avval transkripsiya qiling, keyin intentni JSON qilib qaytaring.",
    },
  ];
  if (input.audio) {
    parts.push({
      inlineData: {
        mimeType: input.audio.mimeType || "audio/ogg",
        data: bytesToBase64(input.audio.bytes),
      },
    });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetchFn(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: buildDoctorCommandSystemPrompt(input.clinic) }] },
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1024,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    let summary = "";
    try {
      summary = sanitizeGeminiErrorText(await response.text(), apiKey);
    } catch {
      summary = "";
    }
    throw new Error(summary ? `Gemini API error ${response.status}: ${summary}` : `Gemini API error ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  const text = (data.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => part.thought !== true)
    .map((part) => part.text)
    .filter((value): value is string => Boolean(value))
    .join("\n");
  const json = extractJsonObject(text);
  const parsed = doctorCommandParseSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error("Gemini command JSON was invalid");
  }
  const language =
    parsed.data.language ||
    detectDoctorLanguage(parsed.data.transcript || userText);
  return {
    ...parsed.data,
    language,
    transcript: parsed.data.transcript || userText,
  };
}

export function geminiApiKeyFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env["GEMINI_API_KEY"]?.trim();
  return key && key.length > 0 ? key : null;
}
