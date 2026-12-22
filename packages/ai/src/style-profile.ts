import { maskPii } from "./mask.js";
import type { AiProvider } from "./provider.js";

export const STYLE_ANALYSIS_MARKER = "STYLE_PROFILE_JSON";
export const STYLE_SAMPLE_MIN = 3;
export const STYLE_LIVE_REFRESH_MIN_NEW = 8;
export const STYLE_EXAMPLE_COUNT = 5;
export const TELEGRAM_EXPORT_MAX_BYTES = 5 * 1024 * 1024;
export const TELEGRAM_EXPORT_SAMPLE_MIN = 40;
export const TELEGRAM_EXPORT_SAMPLE_MAX = 80;

export type StyleFormality = "siz" | "sen" | "mixed";
export type StyleLength = "short" | "medium" | "long";
export type StyleEmojiUsage = "none" | "rare" | "frequent";
export type StyleLanguageMix = "uz" | "ru" | "mixed";

export interface StyleProfile {
  greetingHabits: string;
  formality: StyleFormality;
  averageMessageLength: StyleLength;
  emojiUsage: StyleEmojiUsage;
  languageMix: StyleLanguageMix;
  signaturePhrases: string[];
  closingStyle: string;
  toneSummary: string;
  examples: string[];
}

export interface StyleAnalysisResult {
  profile: StyleProfile;
  sampleCount: number;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  usedFallback: boolean;
}

const EMOJI = /\p{Extended_Pictographic}/gu;
const CYRILLIC = /[А-Яа-яЁё]/;
const LATIN = /[A-Za-zOʻGʻʼ'`]/;
const SIZ = /\b(siz|sizga|sizni|sizning|sizlar)\b/gi;
const SEN = /\b(sen|senga|seni|sening)\b/gi;
const GREETING =
  /^(assalomu alaykum|assalom|salom|hello|hi|здравствуйте|привет|добрый день|добрый вечер)\b/i;
const PRICE = /\b\d[\d\s]{2,}\s*(so['’`]?m|сум|uzs)\b/gi;

export const STYLE_ANALYSIS_SYSTEM_PROMPT = `${STYLE_ANALYSIS_MARKER}
Siz yozish uslubini tahlil qiluvchi yordamchisiz. Faqat JSON qaytaring.
Shifokorning BEMORGA yozgan javoblaridan uslub profilini chiqaring.
Qoidalar:
- Faqat shifokor uslubi: salomlashish, siz/sen, uzunlik, emoji, o'zbek/rus aralashuvi, imzo iboralari, ohang.
- Bemor ismi, telefon, manzil, karta yoki boshqa PII ni qaytarmang. Namunalar allaqachon maskalangan.
- Narx, slot, tashxis yoki dori o'ylab topmang va namunalardan ko'chirmang.
- 3–5 ta qisqa, anonim uslub namunasini examples ichida bering.
JSON maydonlari:
{
  "greetingHabits": string,
  "formality": "siz" | "sen" | "mixed",
  "averageMessageLength": "short" | "medium" | "long",
  "emojiUsage": "none" | "rare" | "frequent",
  "languageMix": "uz" | "ru" | "mixed",
  "signaturePhrases": string[],
  "closingStyle": string,
  "toneSummary": string,
  "examples": string[]
}`;

function stripFences(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced?.[1] ?? trimmed).trim();
}

function asFormality(value: unknown): StyleFormality {
  return value === "siz" || value === "sen" || value === "mixed" ? value : "mixed";
}

function asLength(value: unknown): StyleLength {
  return value === "short" || value === "medium" || value === "long" ? value : "medium";
}

function asEmoji(value: unknown): StyleEmojiUsage {
  return value === "none" || value === "rare" || value === "frequent" ? value : "rare";
}

function asLanguage(value: unknown): StyleLanguageMix {
  return value === "uz" || value === "ru" || value === "mixed" ? value : "uz";
}

function cleanPhrase(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (trimmed.length < 2 || trimmed.length > 80) return null;
  if (/\+998|\[PHONE_|\[PATIENT_NAME\]|\[CARD_|\[ADDRESS_/.test(trimmed) && trimmed.length < 8) {
    return null;
  }
  return trimmed;
}

export function parseStyleProfile(raw: unknown): StyleProfile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const greetingHabits = typeof row.greetingHabits === "string" ? row.greetingHabits.trim() : "";
  const closingStyle = typeof row.closingStyle === "string" ? row.closingStyle.trim() : "";
  const toneSummary = typeof row.toneSummary === "string" ? row.toneSummary.trim() : "";
  if (!toneSummary && !greetingHabits) return null;
  const signaturePhrases = Array.isArray(row.signaturePhrases)
    ? row.signaturePhrases.map(cleanPhrase).filter((item): item is string => Boolean(item)).slice(0, 8)
    : [];
  const examples = Array.isArray(row.examples)
    ? row.examples
        .map(cleanPhrase)
        .filter((item): item is string => Boolean(item))
        .map((item) => sanitizeStyleExample(item))
        .slice(0, STYLE_EXAMPLE_COUNT)
    : [];
  return {
    greetingHabits: greetingHabits || "Odatiy salomlashish aniqlanmadi.",
    formality: asFormality(row.formality),
    averageMessageLength: asLength(row.averageMessageLength),
    emojiUsage: asEmoji(row.emojiUsage),
    languageMix: asLanguage(row.languageMix),
    signaturePhrases,
    closingStyle: closingStyle || "Qisqa yakun.",
    toneSummary: toneSummary || "Iliq va aniq klinik uslub.",
    examples,
  };
}

export function parseStyleProfileJson(text: string): StyleProfile | null {
  try {
    return parseStyleProfile(JSON.parse(stripFences(text)));
  } catch {
    return null;
  }
}

export function sanitizeStyleExample(text: string): string {
  return maskPii(text.replace(PRICE, "[PRICE]")).masked.replace(/\s+/g, " ").trim().slice(0, 220);
}

export function maskStyleSamples(
  samples: readonly string[],
  knownNames: readonly string[] = [],
): string[] {
  return samples
    .map((sample) => maskPii(sample, knownNames).masked.replace(/\s+/g, " ").trim())
    .filter((sample) => sample.length >= 2);
}

function emojiCount(text: string): number {
  return text.match(EMOJI)?.length ?? 0;
}

function languageOf(samples: readonly string[]): StyleLanguageMix {
  let uz = 0;
  let ru = 0;
  for (const sample of samples) {
    if (CYRILLIC.test(sample)) ru += 1;
    if (LATIN.test(sample) || /o['’`]|g['’`]|sh|ch/i.test(sample)) uz += 1;
  }
  if (uz > 0 && ru > 0) return "mixed";
  if (ru > uz) return "ru";
  return "uz";
}

function formalityOf(samples: readonly string[]): StyleFormality {
  let siz = 0;
  let sen = 0;
  for (const sample of samples) {
    siz += sample.match(SIZ)?.length ?? 0;
    sen += sample.match(SEN)?.length ?? 0;
  }
  if (siz > 0 && sen > 0) return "mixed";
  if (sen > siz) return "sen";
  return "siz";
}

function lengthOf(samples: readonly string[]): StyleLength {
  if (!samples.length) return "medium";
  const avg = samples.reduce((sum, sample) => sum + sample.length, 0) / samples.length;
  if (avg < 60) return "short";
  if (avg > 180) return "long";
  return "medium";
}

function emojiOf(samples: readonly string[]): StyleEmojiUsage {
  const total = samples.reduce((sum, sample) => sum + emojiCount(sample), 0);
  if (total === 0) return "none";
  if (total / Math.max(samples.length, 1) >= 0.6) return "frequent";
  return "rare";
}

function greetingOf(samples: readonly string[]): string {
  const hits = samples
    .map((sample) => sample.match(GREETING)?.[0]?.trim())
    .filter((value): value is string => Boolean(value));
  if (!hits.length) return "Salomlashish har doim ham yozilmaydi; ko'pincha to'g'ridan-to'g'ri javob.";
  const unique = [...new Set(hits.map((item) => item.replace(/[!.]+$/, "")))];
  return `Ko'p uchraydigan salom: ${unique.slice(0, 3).join("; ")}.`;
}

function phrasesOf(samples: readonly string[]): string[] {
  const counts = new Map<string, number>();
  for (const sample of samples) {
    const parts = sample
      .split(/[.!?]+/)
      .map((part) => part.trim())
      .filter((part) => part.length >= 8 && part.length <= 60);
    for (const part of parts) {
      const key = part.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 5)
    .map(([phrase]) => phrase);
}

function closingOf(samples: readonly string[]): string {
  const last = samples
    .map((sample) => sample.split(/[.!?]/).map((part) => part.trim()).filter(Boolean).at(-1) ?? "")
    .filter((part) => part.length >= 4 && part.length <= 50);
  if (!last.length) return "Qisqa, ishchan yakun.";
  return `Odatiy yakun: ${last[0]}`;
}

/** Deterministic style extraction used in mock/test mode and as Gemini fallback. */
export function heuristicAnalyzeStyle(samples: readonly string[]): StyleProfile {
  const cleaned = samples.map((sample) => sanitizeStyleExample(sample)).filter(Boolean);
  const formality = formalityOf(cleaned);
  const languageMix = languageOf(cleaned);
  const averageMessageLength = lengthOf(cleaned);
  const emojiUsage = emojiOf(cleaned);
  const greetingHabits = greetingOf(cleaned);
  const signaturePhrases = phrasesOf(cleaned);
  const examples = [...cleaned]
    .sort((a, b) => Math.abs(a.length - 80) - Math.abs(b.length - 80))
    .slice(0, STYLE_EXAMPLE_COUNT);
  const toneBits = [
    formality === "sen" ? "yaqin, senlab" : formality === "siz" ? "hurmat bilan, sizlab" : "aralash murojaat",
    averageMessageLength === "short" ? "qisqa jumlalar" : averageMessageLength === "long" ? "batafsil javoblar" : "o'rtacha uzunlik",
    languageMix === "mixed" ? "o'zbek-rus aralash" : languageMix === "ru" ? "asosan ruscha" : "asosan o'zbekcha",
    emojiUsage === "none" ? "emojisiz" : emojiUsage === "frequent" ? "emoji bilan" : "kam emoji",
  ];
  return {
    greetingHabits,
    formality,
    averageMessageLength,
    emojiUsage,
    languageMix,
    signaturePhrases,
    closingStyle: closingOf(cleaned),
    toneSummary: `Shifokor uslubi: ${toneBits.join(", ")}.`,
    examples,
  };
}

export function formatStyleProfileForPrompt(
  profile: StyleProfile,
  customNotes?: string | null,
): string {
  const examples = profile.examples
    .slice(0, STYLE_EXAMPLE_COUNT)
    .map((example, index) => `${index + 1}. ${sanitizeStyleExample(example)}`)
    .join("\n");
  const notes = customNotes?.trim();
  return [
    "Shifokor uslubi (faqat ohang va yozish tarzi; xavfsizlik qoidalari ustun):",
    `- Ohang: ${profile.toneSummary}`,
    `- Salomlashish: ${profile.greetingHabits}`,
    `- Murojaat: ${profile.formality}`,
    `- Xabar uzunligi: ${profile.averageMessageLength}`,
    `- Emoji: ${profile.emojiUsage}`,
    `- Til: ${profile.languageMix}`,
    `- Imzo iboralar: ${profile.signaturePhrases.join("; ") || "yo'q"}`,
    `- Yakun: ${profile.closingStyle}`,
    notes ? `- Shifokor eslatmalari: ${notes}` : "",
    examples ? `Anonim uslub namunalari:\n${examples}` : "",
    "Javob yozayotganda shu tabiiy ohang, salom, ibora, qisqalik va o'zbek/rus uslubiga yaqin turing.",
    "Uslub hech qachon xavfsizlikdan ustun emas: narx/slot o'ylab topmang, tashxis qo'ymang, dori yozmang, 103 va handoff_to_doctor qoidalarini saqlang.",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function analyzeDoctorStyle(params: {
  samples: readonly string[];
  knownNames?: readonly string[];
  provider: AiProvider;
}): Promise<StyleAnalysisResult> {
  const masked = maskStyleSamples(params.samples, params.knownNames ?? []);
  if (masked.length < STYLE_SAMPLE_MIN) {
    throw new Error("STYLE_SAMPLES_TOO_FEW");
  }

  const fallback = (): StyleAnalysisResult => ({
    profile: heuristicAnalyzeStyle(masked),
    sampleCount: masked.length,
    provider: params.provider.provider,
    model: params.provider.model,
    inputTokens: 0,
    outputTokens: 0,
    usedFallback: true,
  });

  if (params.provider.provider === "mock" || params.provider.provider === "unconfigured") {
    return fallback();
  }

  try {
    const completion = await params.provider.complete({
      disableTools: true,
      maxOutputTokens: 1200,
      messages: [
        { role: "system", content: STYLE_ANALYSIS_SYSTEM_PROMPT },
        {
          role: "user",
          content: `PII maskalangan shifokor javoblari (${masked.length} ta):\n${masked
            .map((sample, index) => `${index + 1}. ${sample}`)
            .join("\n")}`,
        },
      ],
    });
    const parsed = parseStyleProfileJson(completion.text);
    if (!parsed) return { ...fallback(), inputTokens: completion.inputTokens, outputTokens: completion.outputTokens };
    return {
      profile: {
        ...parsed,
        examples: parsed.examples.length ? parsed.examples : heuristicAnalyzeStyle(masked).examples,
      },
      sampleCount: masked.length,
      provider: params.provider.provider,
      model: params.provider.model,
      inputTokens: completion.inputTokens,
      outputTokens: completion.outputTokens,
      usedFallback: false,
    };
  } catch {
    return fallback();
  }
}
