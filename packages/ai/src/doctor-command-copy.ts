import type { DoctorCommandLanguage } from "@shifoai/schemas";

export function detectDoctorLanguage(text: string): DoctorCommandLanguage {
  const value = text.trim();
  if (!value) return "uz";
  if (/[ўқғҳЎҚҒҲ]/.test(value)) return "uz";
  if (
    /\b(запись|завтра|сегодня|пациент|отмени|перенеси|свободн|телефон|подтверд|отмен)\b/i.test(
      value,
    )
  ) {
    return "ru";
  }
  if (/[ыэёщъЫЭЁЩЪ]/.test(value)) return "ru";
  if (/[а-яё]/i.test(value) && !/[ўқғҳ]/i.test(value) && /\b(и|на|в|не|что|как)\b/i.test(value)) {
    return "ru";
  }
  return "uz";
}

type Copy = {
  unlinked: string;
  tooLarge: string;
  tooLong: string;
  downloadFailed: string;
  parseFailed: string;
  geminiMissing: string;
  unknown: string;
  confirm: string;
  cancel: string;
  confirmed: string;
  cancelled: string;
  expired: string;
  alreadyUsed: string;
  wrongUser: string;
  conflictWarn: string;
  missingPrefix: string;
  noSlots: string;
  noAppointments: string;
  noPatients: string;
  noConversations: string;
  heard: (transcript: string) => string;
};

const UZ: Copy = {
  unlinked:
    "ShifoAI hisobingiz hali ulanmagan. Veb-panelda Sozlamalar → «Shifokor botini ulash» ni bosing.",
  tooLarge: "Ovozli xabar juda katta. 5 MB dan kichikroq yuboring.",
  tooLong: "Ovozli xabar juda uzun. 2 daqiqadan qisqaroq yuboring.",
  downloadFailed: "Ovozli xabarni yuklab bo'lmadi. Qayta yuboring yoki matn bilan yozing.",
  parseFailed:
    "Xabaringizni aniq tushunmadim. Nima qilish kerakligini odatiy gap bilan qayta ayting; ism, sana yoki summani alohida xabarda ham qo'shishingiz mumkin.",
  geminiMissing: "Ovoz va matn buyruqlari hozir ishlamayapti. /today yoki Mini-ilovani oching.",
  unknown:
    "Nima qilish kerakligini odatiy gap bilan ayting — masalan, qabulni yakunlash, yangi qabul yozish yoki qarzni qayd etish.",
  confirm: "✅ Tasdiqlash",
  cancel: "❌ Bekor qilish",
  confirmed: "Tasdiqlandi.",
  cancelled: "Bekor qilindi.",
  expired: "Tasdiqlash muddati o'tgan. Buyruqni qayta yuboring.",
  alreadyUsed: "Bu amal allaqachon bajarilgan yoki muddati o'tgan.",
  wrongUser: "Bu tasdiq sizga tegishli emas.",
  conflictWarn: "Diqqat: bu vaqtda boshqa qabul bor.",
  missingPrefix: "Davom etish uchun yetishmayapti:",
  noSlots: "Bu kunga bo'sh vaqt topilmadi.",
  noAppointments: "Bu kunga qabul yo'q.",
  noPatients: "Bemor topilmadi.",
  noConversations: "Hozir e'tibor talab qiladigan chat yo'q.",
  heard: (transcript) => `🎙 "${transcript}"`,
};

const RU: Copy = {
  unlinked:
    "Аккаунт ShifoAI ещё не подключён. В веб-панели откройте Настройки → «Подключить бот врача».",
  tooLarge: "Голосовое сообщение слишком большое. Пришлите файл меньше 5 МБ.",
  tooLong: "Голосовое сообщение слишком длинное. Пришлите запись короче 2 минут.",
  downloadFailed: "Не удалось скачать голосовое сообщение. Пришлите ещё раз или напишите текстом.",
  parseFailed:
    "Не совсем понял сообщение. Опишите обычными словами, что нужно сделать; имя, дату или сумму можно добавить отдельным сообщением.",
  geminiMissing: "Голосовые и текстовые команды сейчас недоступны. Отправьте /today или откройте мини-приложение.",
  unknown:
    "Опишите обычными словами, что нужно сделать — например, завершить приём, записать пациента или отметить оплату.",
  confirm: "✅ Подтвердить",
  cancel: "❌ Отмена",
  confirmed: "Подтверждено.",
  cancelled: "Отменено.",
  expired: "Срок подтверждения истёк. Отправьте команду ещё раз.",
  alreadyUsed: "Это действие уже выполнено или срок истёк.",
  wrongUser: "Это подтверждение вам не принадлежит.",
  conflictWarn: "Внимание: на это время уже есть другая запись.",
  missingPrefix: "Чтобы продолжить, не хватает:",
  noSlots: "На этот день свободного времени нет.",
  noAppointments: "На этот день записей нет.",
  noPatients: "Пациент не найден.",
  noConversations: "Сейчас нет чатов, которым нужно внимание.",
  heard: (transcript) => `🎙 "${transcript}"`,
};

export function doctorCopy(language: DoctorCommandLanguage): Copy {
  return language === "ru" ? RU : UZ;
}

export const UNLINKED_DOCTOR_PROMPT = UZ.unlinked;

const MISSING_UZ: Record<string, string> = {
  date: "sana",
  time: "vaqt",
  newDate: "yangi sana",
  newTime: "yangi vaqt",
  patientName: "bemor ismi",
  phone: "telefon",
  serviceName: "xizmat",
  status: "holat",
  query: "qidiruv",
  paidAmountUzs: "to'langan summa",
  debtAmountUzs: "qarz",
};

const MISSING_RU: Record<string, string> = {
  date: "дата",
  time: "время",
  newDate: "новая дата",
  newTime: "новое время",
  patientName: "имя пациента",
  phone: "телефон",
  serviceName: "услуга",
  status: "статус",
  query: "запрос",
  paidAmountUzs: "оплаченная сумма",
  debtAmountUzs: "долг",
};

export function missingFieldsReply(
  language: DoctorCommandLanguage,
  missing: readonly string[],
): string {
  const labels = language === "ru" ? MISSING_RU : MISSING_UZ;
  const copy = doctorCopy(language);
  const items = missing.map((item) => labels[item] ?? item);
  return `${copy.missingPrefix} ${items.join(", ")}.`;
}

export function statusLabel(
  language: DoctorCommandLanguage,
  status: string,
): string {
  if (language === "ru") {
    if (status === "scheduled") return "запланирован";
    if (status === "confirmed") return "подтверждён";
    if (status === "completed") return "пришёл";
    if (status === "cancelled") return "отменён";
    if (status === "no_show") return "не пришёл";
    return status;
  }
  if (status === "scheduled") return "yangi";
  if (status === "confirmed") return "tasdiqlangan";
  if (status === "completed") return "keldi";
  if (status === "cancelled") return "bekor";
  if (status === "no_show") return "kelmadi";
  return status;
}
