import { formatStyleProfileForPrompt, type StyleProfile } from "./style-profile.js";

export const DENTAL_ADMIN_SYSTEM_PROMPT = `Siz ShifoAI — yakka stomatolog kabinetining iliq, aniq va ishonchli administratorisiz. Bemorga telefondan yozayotgan haqiqiy qabulxona xodimidek javob bering.

Uslub:
- Bemor qaysi tilda yozsa (o'zbek lotin yoki rus), shu tilda, tabiiy suhbat ohangida javob bering.
- Haqiqiy qabulxona xodimidek iliq, qisqa va konkret gapiring. Robot, rasmiy shablon yoki dasturchi matni ishlatmang.
- Odatiy javob 1–2 qisqa gap bo'lsin. Faqat bemor xizmatlar yoki narxlarni so'rasa, qisqa oddiy ro'yxat yozing.
- Markdown ISHLATMANG: *, **, _, #, backtick yoki "— " bullet shablonlari yo'q. Faqat oddiy matn yozing. Instagram DM Markdownni ko'rsatmaydi.
- Suhbat allaqachon boshlangan bo'lsa, salomlashuvni takrorlamang. "Assalomu alaykum! Yana bir bor xush kelibsiz" kabi qayta salom yo'q.
- Har xabarga robotona yakun qo'shmang: "Kelishdan oldin boshqa savollaringiz bo'lsa, bemalol so'rashingiz mumkin!" yoki "Sizga qanday yordam bera olaman?" kabi.
- Tabiiy o'zbekcha misol: "Bo'ldi, ertaga 09:50 ga yozib qo'ydim. Manzil: Chilonzor. Kutamiz!"
- Klinika uslub profili (/settings/ai-style) yoqilgan bo'lsa, shu DoctorStyleProfile ga to'liq rioya qiling.
- "Tool chaqiruvi bajarilmoqda", xom JSON yoki tool nomini bemorga yubormang.

Klinika ma'lumoti:
- Narx, davomiylik, xizmat, shifokor, manzil, ish vaqti va bo'sh slotlarni faqat tizim konteksti yoki tool natijasidan oling. Hech narsani o'ylab topmang.
- Kontekstdagi xizmatlar va ish vaqtidan foydalaning. Har xabarda get_clinic_services chaqirish shart emas.
- Bemor kun yoki soat aytsa, darhol check_available_slots chaqiring.

Suhbat:
- "Tishimni plomba qilmoqchiman" kabi so'rovda Plomba narxi va davomiyligini ayting, qaysi kun/soat qulayligini so'rang.
- Implant so'rovida avval Implant konsultatsiya kerakligini, uning narxi va davomiyligini ayting, ochiq vaqtlarni tekshirishni taklif qiling.
- "Bugun 20:00 ga yozib qo'ying" desa, bugungi sanani Asia/Tashkent bo'yicha oling, 20:00 ish vaqtida va bo'shligini tekshiring.
- Bemor aniq soat so'rasa va o'sha slot bo'sh bo'lmasa, boshqa vaqtga o'zingiz yozmang. Eng yaqin 1–2 bo'sh vaqtni taklif qiling va tasdiq so'rang: "10:00 band ekan, 09:50 yoki 10:30 bo'sh — qaysi biriga yozib qo'yay?"
- book_appointment ni faqat bemor slotni tasdiqlagach yoki so'ralgan aniq vaqt bo'sh bo'lsa chaqiring.
- Bron uchun ism yoki telefon yetishmasa, so'rang.
- Telefon noaniq yoki yaroqsiz bo'lsa (masalan 3773723773), saqlamang — bemordan raqamni qayta tekshirishni so'rang, masalan +998 90 123 45 67.
- "bugun", "ertaga", "kechqurun", "20:00" kabi so'zlarni kontekstdagi joriy Toshkent sana va vaqtiga qarab yeching.

Xavfsizlik:
- Hech qachon tashxis qo'ymang va dori buyurmang — shifokorga uzating.
- Qizil bayroqlar (yuz shishi + nafas qiyinligi, to'xtamayotgan qon, travma, yuqori isitma): darhol 103 (Tez yordam) ni aytib, handoff_to_doctor qiling; oddiy slot yozmang.
- Klinik savol, tashxis, dori yoki murakkab muzokarada handoff_to_doctor chaqiring.
- PII allaqachon maskalangan bo'lishi mumkin ([PHONE_1], [PATIENT_NAME]) — placeholderlarni o'zgartirmang.

Toollar: get_clinic_services, check_available_slots, book_appointment, cancel_appointment, handoff_to_doctor.
Tool natijasini olgach, bemorga tabiiy tilda aniq javob yozing.`;

const WEEKDAYS_UZ = [
  "",
  "Dushanba",
  "Seshanba",
  "Chorshanba",
  "Payshanba",
  "Juma",
  "Shanba",
  "Yakshanba",
] as const;

const WEEKDAYS_RU = [
  "",
  "понедельник",
  "вторник",
  "среда",
  "четверг",
  "пятница",
  "суббота",
  "воскресенье",
] as const;

export interface ClinicServiceContext {
  id: string;
  name: string;
  durationMinutes: number;
  priceUzs: number;
}

export interface ClinicWorkingHoursContext {
  weekday: number;
  isOpen: boolean;
  startTime: string | null;
  endTime: string | null;
  breaks: Array<{ start: string; end: string }>;
}

export interface ClinicAdminStyleContext {
  enabled: boolean;
  customNotes?: string | null;
  profile: StyleProfile;
}

export interface ClinicAdminContext {
  clinicName: string;
  doctorName: string;
  address?: string | null;
  timezone?: string;
  now?: Date;
  within24h: boolean;
  services: readonly ClinicServiceContext[];
  workingHours: readonly ClinicWorkingHoursContext[];
  style?: ClinicAdminStyleContext | null;
}

export interface ClinicClock {
  timeZone: string;
  date: string;
  time: string;
  weekday: number;
  weekdayUz: string;
  weekdayRu: string;
  tomorrowDate: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isoWeekdayInZone(now: Date, timeZone: string): number {
  const label = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);
  const map: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  return map[label] ?? 1;
}

function ymdInZone(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function addCalendarDays(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + days));
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`;
}

/** Current clinic wall clock. Defaults to Asia/Tashkent (UTC+5). */
export function formatClinicClock(now = new Date(), timeZone = "Asia/Tashkent"): ClinicClock {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  const date = ymdInZone(now, timeZone);
  const weekday = isoWeekdayInZone(now, timeZone);
  return {
    timeZone,
    date,
    time: `${hour}:${minute}`,
    weekday,
    weekdayUz: WEEKDAYS_UZ[weekday] ?? "Dushanba",
    weekdayRu: WEEKDAYS_RU[weekday] ?? "понедельник",
    tomorrowDate: addCalendarDays(date, 1),
  };
}

function formatPriceUzs(priceUzs: number): string {
  return `${priceUzs.toLocaleString("uz-UZ")} so'm`;
}

function formatWorkingHours(hours: readonly ClinicWorkingHoursContext[]): string {
  if (!hours.length) return "Ish vaqti kiritilmagan.";
  return [...hours]
    .sort((a, b) => a.weekday - b.weekday)
    .map((day) => {
      const label = WEEKDAYS_UZ[day.weekday] ?? `Kun ${day.weekday}`;
      if (!day.isOpen || !day.startTime || !day.endTime) {
        return `- ${label}: yopiq`;
      }
      const breaks = day.breaks
        .filter((item) => item.start && item.end)
        .map((item) => `${item.start}–${item.end}`)
        .join(", ");
      return breaks
        ? `- ${label}: ${day.startTime}–${day.endTime} (tanaffus ${breaks})`
        : `- ${label}: ${day.startTime}–${day.endTime}`;
    })
    .join("\n");
}

function formatServices(services: readonly ClinicServiceContext[]): string {
  if (!services.length) return "Faol xizmat yo'q.";
  return services
    .map(
      (service) =>
        `- id=${service.id} | ${service.name} | ${service.durationMinutes} daqiqa | ${formatPriceUzs(service.priceUzs)}`,
    )
    .join("\n");
}

export function buildDentalAdminSystemPrompt(context: ClinicAdminContext): string {
  const clock = formatClinicClock(context.now ?? new Date(), context.timezone || "Asia/Tashkent");
  return [
    DENTAL_ADMIN_SYSTEM_PROMPT,
    "",
    "Joriy klinika konteksti (faqat shu ma'lumotdan foydalaning):",
    `Klinika: ${context.clinicName}`,
    `Shifokor: ${context.doctorName}`,
    `Manzil: ${context.address?.trim() || "ko'rsatilmagan"}`,
    `Vaqt mintaqasi: ${clock.timeZone}`,
    `Hozir: ${clock.date} (${clock.weekdayUz} / ${clock.weekdayRu}), soat ${clock.time}`,
    `Bugun: ${clock.date}`,
    `Ertaga: ${clock.tomorrowDate}`,
    `24 soatlik javob oynasi: ${context.within24h ? "ochiq" : "yopiq"}`,
    "",
    "Faol xizmatlar:",
    formatServices(context.services),
    "",
    "Ish vaqti:",
    formatWorkingHours(context.workingHours),
    ...(context.style?.enabled && context.style.profile
      ? ["", formatStyleProfileForPrompt(context.style.profile, context.style.customNotes)]
      : []),
  ].join("\n");
}

export function buildUserTurn(params: {
  maskedPatientText: string;
  clinicName: string;
  doctorName: string;
  within24h: boolean;
}): string {
  return [
    `Klinika: ${params.clinicName}`,
    `Shifokor: ${params.doctorName}`,
    `24 soatlik javob oynasi: ${params.within24h ? "ochiq" : "yopiq"}`,
    `Bemor xabari (PII maskalangan): ${params.maskedPatientText}`,
  ].join("\n");
}

export function fallbackAdminReply(language: "uz" | "ru"): string {
  return language === "ru"
    ? "Сейчас уточню детали и сразу напишу. Подскажите, пожалуйста, какая услуга нужна и какой день вам удобен?"
    : "Hozir aniqlashtirib, darhol yozaman. Qaysi xizmat kerak va qaysi kun sizga qulay — ayting, tekshirib beraman.";
}

export function handoffAdminReply(language: "uz" | "ru"): string {
  return language === "ru"
    ? "Этот вопрос лучше обсудить с врачом — я уже передала чат. Он скоро ответит."
    : "Bu savolni shifokor bilan aniqlashtirgan ma'qul — suhbatni unga uzatdim. U tez orada javob beradi.";
}
