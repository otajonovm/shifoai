import { formatUzsAmount } from "./uzs-amount.js";

export type DigestType = "morning" | "evening";

export interface MorningDigestAppointment {
  startsAt: Date;
  patientName: string;
  serviceName: string | null;
}

export interface MorningDigestInput {
  dateYmd: string;
  appointments: MorningDigestAppointment[];
}

export interface EveningDigestInput {
  dateYmd: string;
  completed: number;
  noShow: number;
  cancelled: number;
  paidUzs: number;
  debtUzs: number;
  tomorrowCount: number;
}

function formatHm(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

export function formatMorningDigest(input: MorningDigestInput): string {
  if (input.appointments.length === 0) {
    return [
      `Xayrli tong. Bugun ${input.dateYmd} (Toshkent).`,
      "Bugun hali qabullar yozilmagan.",
    ].join("\n");
  }
  const first = input.appointments[0]!;
  const lines = [
    `Xayrli tong. Bugun ${input.appointments.length} ta qabul (Toshkent).`,
    `Birinchi: ${formatHm(first.startsAt)} — ${first.patientName}, ${first.serviceName ?? "xizmat"}.`,
    "Jadval:",
    ...input.appointments.map(
      (row) =>
        `${formatHm(row.startsAt)} — ${row.patientName}, ${row.serviceName ?? "xizmat"}`,
    ),
  ];
  return lines.join("\n");
}

export function formatEveningDigest(input: EveningDigestInput): string {
  return [
    `Kechqurungi hisobot ${input.dateYmd} (Toshkent):`,
    `Yakunlangan: ${input.completed}`,
    `Kelmadi / bekor: ${input.noShow} / ${input.cancelled}`,
    `Kassa: ${formatUzsAmount(input.paidUzs)}`,
    `Qarz: ${formatUzsAmount(input.debtUzs)}`,
    `Ertangi qabullar: ${input.tomorrowCount}`,
  ].join("\n");
}

export function digestClaimKey(input: {
  clinicId: string;
  userId: string;
  digestType: DigestType;
  tashkentDate: string;
}): string {
  return `${input.clinicId}:${input.userId}:${input.digestType}:${input.tashkentDate}`;
}

export function shouldSendDigest(params: {
  digestType: DigestType;
  enabled: boolean;
  scheduledHm: string;
  nowHm: string;
}): boolean {
  return params.enabled && params.scheduledHm === params.nowHm;
}

export function tashkentHmNow(now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
}

export function tashkentYmdNow(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
