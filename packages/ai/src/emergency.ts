export interface EmergencyDetection {
  isEmergency: boolean;
  reason: string | null;
  replyUz: string | null;
  replyRu: string | null;
}

const RED_FLAGS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /nafas\s*(olish|qiyin)|дыхат|задых|breath(ing)?\s*(hard|difficult)|swelling.*face|yuz.*shish|лицо.*опух|қон\s*тўхтама|qon\s*to'?xtama|bleeding|кровотеч|травм|trauma|юқори\s*иситма|yuqori\s*isitma|high\s*fever|нестерпим|чидаб\s*бўлмас|jiddiy\s*og'?riq/i,
    reason: "red_flag_dental_medical",
  },
  {
    pattern: /\b103\b|tez\s*yordam|скор(ая|ую)|ambulance/i,
    reason: "mentions_emergency_services",
  },
];

const REPLY_UZ =
  "Bu holatda darhol 103 (Tez yordam) ga qo'ng'iroq qiling. Men shifokorga uzataman — u tez orada javob beradi.";
const REPLY_RU =
  "В этой ситуации сразу вызовите 103 (Скорая помощь). Я передаю чат врачу — он скоро ответит.";

export function detectEmergency(text: string): EmergencyDetection {
  for (const flag of RED_FLAGS) {
    if (flag.pattern.test(text)) {
      return {
        isEmergency: true,
        reason: flag.reason,
        replyUz: REPLY_UZ,
        replyRu: REPLY_RU,
      };
    }
  }
  return { isEmergency: false, reason: null, replyUz: null, replyRu: null };
}

export function preferLanguage(text: string): "uz" | "ru" {
  if (/[а-яё]/i.test(text)) return "ru";
  return "uz";
}
