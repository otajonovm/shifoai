import {
  doctorCommandParseSchema,
  type DoctorCommandParse,
} from "@shifoai/schemas";
import { DEFAULT_GEMINI_MODEL } from "./provider.js";
import { formatClinicClock } from "./prompt.js";
import { detectDoctorLanguage } from "./doctor-command-copy.js";
import { maskPii, unmaskPii } from "./mask.js";

const GEMINI_ERROR_SUMMARY_MAX = 180;

export interface DoctorCommandClinicContext {
  clinicName: string;
  now?: Date;
  services: Array<{ id: string; name: string; durationMinutes: number }>;
  context?: {
    transcript: string;
    intent: string;
    args: Record<string, unknown>;
  };
}

export interface DoctorCommandParseInput {
  text?: string;
  audio?: { bytes: Uint8Array; mimeType: string };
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
  const contextNames =
    typeof clinic.context?.args["patientName"] === "string" ? [clinic.context.args["patientName"]] : [];
  const contextLine = clinic.context
    ? `Oldingi suhbat (10 daqiqalik, faqat shu shifokor/klinika uchun): ${maskPii(JSON.stringify(clinic.context), contextNames).masked}`
    : "Oldingi suhbat yo'q.";
  const services = clinic.services.length
    ? clinic.services
        .map((service) => `- ${service.name} (${service.durationMinutes} daqiqa)`)
        .join("\n")
    : "- xizmatlar kiritilmagan";
  return [
    "Siz ShifoAI shifokor yordamchisisiz. Yakka stomatolog Telegram orqali ovoz yoki matn bilan kabinetni boshqaradi.",
    "Tibbiy xavfsizlik: tashxis qo'ymang, dori/treatment tavsiya qilmang, bemor ma'lumotini to'qimang. Tibbiy so'rovni shifokorga tashrifga/human reviewga yo'naltiring.",
    "Amal xavfsizligi: moliya, bemor o'zgartirish, qabul bekor/ko'chirish va boshqa shaxsga xabar yuborish uchun tasdiqlash talab qiling.",
    "Vazifa: ovozni transkripsiya qiling (agar audio bo'lsa) va bitta JSON qaytaring. Markdown yozmang.",
    "Til: o'zbek lotin, o'zbek kirill yoki rus. language maydoni uz yoki ru bo'lsin.",
    "Sana va vaqtni faqat Asia/Tashkent (UTC+5) bo'yicha yeching.",
    `Hozir: ${clock.date} (${clock.weekdayUz} / ${clock.weekdayRu}), soat ${clock.time}.`,
    `Bugun: ${clock.date}. Ertaga: ${clock.tomorrowDate}. Indinga: keyingi kun ertadan keyin.`,
    "bugun/сегодня = bugungi sana. ertaga/завтра = ertangi sana. indinga = ertadan keyingi kun.",
    "soat 3 da / в 3 часа kabi iboralarni HH:mm ga aylantiring. Klinika odatda kunduzi ishlaydi; 3 deyilsa 15:00, 9 deyilsa 09:00.",
    "Majburiy maydon yetishmasa (masalan yozish uchun sana yoki vaqt), intentni saqlang va missing massiviga yozing. Vaqtni o'ylab topmang.",
    "JSON schema:",
    '{ "language":"uz"|"ru", "transcript":"...", "intent":"...", "missing":[], "reply":"", "args":{ "date":"YYYY-MM-DD", "dateTo":"YYYY-MM-DD", "time":"HH:mm", "newDate":"YYYY-MM-DD", "newTime":"HH:mm", "patientName":"", "phone":"", "serviceName":"", "durationMinutes":30, "notes":"", "status":"scheduled|confirmed|completed|cancelled|no_show", "query":"", "paidAmountUzs":450000, "debtAmountUzs":150000, "settleAmountUzs":150000, "clinicalNote":"", "period":"today|week|month" } }',
    "intent qiymatlari: schedule_lookup, get_schedule, free_slots, get_free_slots, patient_search, find_patient, get_patient_summary, conversations, daily_summary, create_appointment, reschedule_appointment, cancel_appointment, update_appointment_status, upsert_patient, create_patient, update_patient, pause_ai, resume_ai, complete_visit, settle_debt, add_payment, revenue_report, get_revenue, debtors_list, get_debts, get_recall_tasks, get_waitlist, get_action_history, clarify, unknown.",
    "Read-only: schedule_lookup, get_schedule, free_slots, get_free_slots, patient_search, find_patient, get_patient_summary, conversations, daily_summary, revenue_report, get_revenue, debtors_list, get_debts, get_recall_tasks, get_waitlist, get_action_history.",
    "Mutating: create_appointment, reschedule_appointment, cancel_appointment, update_appointment_status, upsert_patient, create_patient, update_patient, pause_ai, resume_ai, complete_visit, settle_debt, add_payment.",
    "Pul: 450 ming = 450000, 1.2 million / 1.5 mln = 1200000 / 1500000, 450 000 = 450000. paidAmountUzs to'langan, debtAmountUzs qolgan qarz.",
    "complete_visit: qabul tugadi, to'lov va izoh. settle_debt: qarzni to'lash. revenue_report: kassa/tushum. debtors_list: qarzdorlar.",
    "period: bugun/сегодня=today, shu hafta=week, shu oy/oylik=month.",
    "status: tasdiqla/подтверди -> confirmed; keldi/пришёл -> completed; kelmadi/не пришёл -> no_show; bekor/отмени -> cancelled.",
    "Klinika xizmatlari:",
    services,
    contextLine,
    `Klinika: ${clinic.clinicName}`,
  ].join("\n");
}

async function geminiGenerate(params: {
  fetchFn: typeof fetch;
  apiKey: string;
  model: string;
  system: string;
  parts: Array<Record<string, unknown>>;
  json: boolean;
}): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`;
  const response = await params.fetchFn(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: params.system }] },
      contents: [{ role: "user", parts: params.parts }],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 1024,
        ...(params.json ? { responseMimeType: "application/json" } : {}),
      },
    }),
  });
  if (!response.ok) {
    let summary = "";
    try {
      summary = sanitizeGeminiErrorText(await response.text(), params.apiKey);
    } catch {
      summary = "";
    }
    throw new Error(
      summary ? `Gemini API error ${response.status}: ${summary}` : `Gemini API error ${response.status}`,
    );
  }
  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  return (data.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => part.thought !== true)
    .map((part) => part.text)
    .filter((value): value is string => Boolean(value))
    .join("\n")
    .trim();
}

function unmaskDoctorParse(
  parsed: DoctorCommandParse,
  tokens: Record<string, string>,
): DoctorCommandParse {
  const args = { ...parsed.args };
  for (const key of ["patientName", "phone", "serviceName", "notes", "query", "clinicalNote"] as const) {
    const value = args[key];
    if (typeof value === "string") {
      args[key] = unmaskPii(value, tokens) as never;
    }
  }
  return {
    ...parsed,
    transcript: unmaskPii(parsed.transcript, tokens),
    ...(parsed.reply ? { reply: unmaskPii(parsed.reply, tokens) } : {}),
    args,
  };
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
  let userText = input.text?.trim() ?? "";
  if (input.audio) {
    userText = await geminiGenerate({
      fetchFn,
      apiKey,
      model,
      system: "Ovozni so'zma-so'z transkripsiya qiling. Faqat transkriptni qaytaring.",
      parts: [
        { text: "Shifokor ovozli xabar yubordi." },
        {
          inlineData: {
            mimeType: input.audio.mimeType || "audio/ogg",
            data: bytesToBase64(input.audio.bytes),
          },
        },
      ],
      json: false,
    });
    if (!userText) throw new Error("Gemini audio transcript was empty");
  }

  const masked = maskPii(userText);
  const text = await geminiGenerate({
    fetchFn,
    apiKey,
    model,
    system: buildDoctorCommandSystemPrompt(input.clinic),
    parts: [{ text: `Shifokor matni:\n${masked.masked}` }],
    json: true,
  });
  const json = extractJsonObject(text);
  const parsed = doctorCommandParseSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error("Gemini command JSON was invalid");
  }
  const restored = unmaskDoctorParse(parsed.data, masked.tokens);
  const language = restored.language || detectDoctorLanguage(restored.transcript || userText);
  return {
    ...restored,
    language,
    transcript: restored.transcript || userText,
  };
}

export function geminiApiKeyFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const key = env["GEMINI_API_KEY"]?.trim();
  return key && key.length > 0 ? key : null;
}
