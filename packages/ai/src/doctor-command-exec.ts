import { withClinic, type ClinicTransaction, type PrismaClient } from "@shifoai/db";
import type {
  DoctorCommandLanguage,
  DoctorCommandParse,
  DoctorPendingPayload,
} from "@shifoai/schemas";
import { doctorCopy, missingFieldsReply, statusLabel } from "./doctor-command-copy.js";
import { extractCheckoutAmounts, formatUzsAmount, parseUzsAmount } from "./uzs-amount.js";
import {
  addCalendarDays,
  appointmentBlockEndMs,
  generateSlots,
  intervalsOverlap,
  tashkentDateTime,
  tashkentDayBounds,
  tashkentHm,
  tashkentYmd,
  type WorkingHoursInput,
} from "./doctor-slots.js";
import {
  normalizePatientName as normalizeName,
  patientNamesMatch,
  selectPatientByPhoneAndName,
} from "./patient-match.js";
import { normalizeAiBookingPhone } from "./phone.js";

const ACTIVE_STATUSES = ["scheduled", "confirmed", "completed"] as const;

export interface DoctorCommandExecResult {
  kind: "reply" | "confirm";
  text: string;
  payload?: DoctorPendingPayload;
}

function namesMatch(fullName: string, query: string): boolean {
  return patientNamesMatch(fullName, query);
}

function formatWhen(date: Date): string {
  return `${tashkentYmd(date)} ${tashkentHm(date)}`;
}

function normalizeIntent(intent: DoctorCommandParse["intent"]): DoctorCommandParse["intent"] {
  if (intent === "get_schedule") return "schedule_lookup";
  if (intent === "get_free_slots") return "free_slots";
  if (intent === "find_patient") return "patient_search";
  if (intent === "get_revenue") return "revenue_report";
  if (intent === "get_debts") return "debtors_list";
  if (intent === "create_patient" || intent === "update_patient") return "upsert_patient";
  return intent;
}

function requiredMissing(parsed: DoctorCommandParse): string[] {
  const missing = new Set(parsed.missing);
  const args = parsed.args;
  const intent = normalizeIntent(parsed.intent);
  if (intent === "create_appointment") {
    if (!args.patientName) missing.add("patientName");
    if (!args.date) missing.add("date");
    if (!args.time) missing.add("time");
  }
  if (parsed.intent === "reschedule_appointment") {
    if (!args.patientName && !args.query) missing.add("patientName");
    if (!args.newDate && !args.date) missing.add("newDate");
    if (!args.newTime && !args.time) missing.add("newTime");
  }
  if (
    parsed.intent === "cancel_appointment" ||
    parsed.intent === "update_appointment_status" ||
    parsed.intent === "pause_ai" ||
    parsed.intent === "resume_ai"
  ) {
    if (!args.patientName && !args.query && !args.phone) missing.add("patientName");
  }
  if (parsed.intent === "update_appointment_status" && !args.status) missing.add("status");
  if (parsed.intent === "complete_visit" || parsed.intent === "settle_debt") {
    if (!args.patientName && !args.query && !args.phone) missing.add("patientName");
  }
  if (intent === "upsert_patient" && !args.patientName) missing.add("patientName");
  if (intent === "patient_search" && !args.patientName && !args.phone && !args.query) {
    missing.add("query");
  }
  if (intent === "free_slots" && !args.date) missing.add("date");
  if (intent === "add_payment") {
    if (!args.patientName && !args.query && !args.phone) missing.add("patientName");
    if (!args.paidAmountUzs) missing.add("paidAmountUzs");
  }
  return [...missing];
}

async function loadClinicBundle(tx: ClinicTransaction, clinicId: string) {
  const [clinic, services, hours] = await Promise.all([
    tx.clinic.findFirst({ where: { id: clinicId } }),
    tx.service.findMany({
      where: { clinicId, isActive: true },
      orderBy: { sortOrder: "asc" },
    }),
    tx.workingHours.findMany({ where: { clinicId } }),
  ]);
  const workingHours: WorkingHoursInput[] = hours.map((row) => ({
    weekday: row.weekday,
    isOpen: row.isOpen,
    startTime: row.startTime,
    endTime: row.endTime,
    breaks: (Array.isArray(row.breaks) ? row.breaks : []) as Array<{ start: string; end: string }>,
  }));
  return { clinic, services, workingHours };
}

function matchService(
  services: Array<{ id: string; name: string; durationMinutes: number }>,
  serviceName: string | undefined,
  durationMinutes: number | undefined,
) {
  if (serviceName) {
    const needle = normalizeName(serviceName);
    const exact = services.find((service) => normalizeName(service.name) === needle);
    if (exact) return exact;
    const partial = services.find(
      (service) =>
        normalizeName(service.name).includes(needle) || needle.includes(normalizeName(service.name)),
    );
    if (partial) return partial;
  }
  if (durationMinutes) {
    const byDuration = services.find((service) => service.durationMinutes === durationMinutes);
    if (byDuration) return byDuration;
  }
  return services[0] ?? null;
}

async function findPatients(
  tx: ClinicTransaction,
  clinicId: string,
  query: { name?: string; phone?: string },
) {
  const phone = query.phone ? normalizeAiBookingPhone(query.phone) : null;
  const rows = await tx.patient.findMany({
    where: { clinicId, mergedIntoId: null },
    orderBy: { fullName: "asc" },
    take: 200,
  });
  return rows.filter((row) => {
    if (phone?.ok && row.phoneE164 === phone.phone) return true;
    if (query.name && namesMatch(row.fullName, query.name)) return true;
    if (query.phone && row.phoneE164?.includes(query.phone.replace(/\D/g, ""))) return true;
    return false;
  });
}

async function findAppointments(
  tx: ClinicTransaction,
  clinicId: string,
  query: { name?: string; phone?: string; date?: string; time?: string },
) {
  const bounds = query.date ? tashkentDayBounds(query.date) : null;
  const phone = query.phone ? normalizeAiBookingPhone(query.phone) : null;
  const rows = await tx.appointment.findMany({
    where: {
      clinicId,
      status: { not: "cancelled" },
      patient: { mergedIntoId: null },
      ...(bounds ? { startsAt: { gte: bounds.from, lte: bounds.to } } : {}),
    },
    include: {
      patient: { select: { fullName: true, phoneE164: true } },
      service: { select: { name: true, durationMinutes: true } },
    },
    orderBy: { startsAt: "asc" },
    take: 100,
  });
  return rows.filter((row) => {
    if (query.name && !namesMatch(row.patient.fullName, query.name)) return false;
    if (phone?.ok && row.patient.phoneE164 !== phone.phone) return false;
    if (!phone?.ok && query.phone && !row.patient.phoneE164?.includes(query.phone.replace(/\D/g, ""))) return false;
    if (query.time && tashkentHm(row.startsAt) !== query.time) return false;
    return true;
  });
}

async function hasConflict(
  tx: ClinicTransaction,
  clinicId: string,
  startsAt: Date,
  durationMinutes: number,
  bufferMinutes: number,
  excludeId?: string,
): Promise<boolean> {
  const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
  const blockEnd = endsAt.getTime() + bufferMinutes * 60_000;
  const existing = await tx.appointment.findMany({
    where: {
      clinicId,
      status: { in: [...ACTIVE_STATUSES] },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { startsAt: true, endsAt: true, bufferMinutes: true },
  });
  if (
    existing.some((row) =>
      intervalsOverlap(
        startsAt.getTime(),
        blockEnd,
        row.startsAt.getTime(),
        appointmentBlockEndMs({
          startsAt: row.startsAt,
          endsAt: row.endsAt,
          bufferMinutes: row.bufferMinutes,
          fallbackDurationMinutes: durationMinutes,
        }),
      ),
    )
  ) {
    return true;
  }
  const holds = await tx.appointmentHold.findMany({
    where: { clinicId, status: "active", expiresAt: { gt: new Date() } },
    select: { slotStart: true, slotEnd: true },
  });
  return holds.some((hold) =>
    intervalsOverlap(
      startsAt.getTime(),
      blockEnd,
      hold.slotStart.getTime(),
      hold.slotEnd.getTime() + bufferMinutes * 60_000,
    ),
  );
}

function resolveAmount(
  explicit: number | undefined,
  fallback: number | null,
): number | null {
  if (typeof explicit === "number" && Number.isFinite(explicit)) return explicit;
  return fallback;
}

async function findVisitAppointment(
  tx: ClinicTransaction,
  clinicId: string,
  query: { name?: string; phone?: string; date?: string; time?: string },
  preferDebt = false,
) {
  const named = await findAppointments(tx, clinicId, query);
  const pool = named.length
    ? named
    : query.name || query.phone
      ? await findAppointments(tx, clinicId, { name: query.name, phone: query.phone })
      : [];
  const usable = pool.filter((row) => row.status !== "cancelled");
  if (!usable.length) return { matches: [] as typeof usable, appointment: null };
  const today = tashkentYmd();
  const todayRows = usable.filter((row) => tashkentYmd(row.startsAt) === today);
  const ranked = (todayRows.length ? todayRows : usable).slice().sort((a, b) => {
    if (preferDebt) {
      const debtDelta = (b.debtAmountUzs ?? 0) - (a.debtAmountUzs ?? 0);
      if (debtDelta !== 0) return debtDelta;
    }
    const aOpen = a.status === "completed" ? 1 : 0;
    const bOpen = b.status === "completed" ? 1 : 0;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return b.startsAt.getTime() - a.startsAt.getTime();
  });
  if (ranked.length > 1 && query.date && query.time) {
    return { matches: ranked, appointment: ranked[0] ?? null };
  }
  if (ranked.length > 1 && todayRows.length > 1 && !query.time) {
    return { matches: ranked, appointment: null };
  }
  return { matches: ranked, appointment: ranked[0] ?? null };
}

function periodBounds(period: "today" | "week" | "month" | undefined, date?: string) {
  const today = date ?? tashkentYmd();
  if (period === "week") {
    const weekday = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tashkent",
      weekday: "short",
    }).format(new Date(`${today}T12:00:00+05:00`));
    const map: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
    const from = addCalendarDays(today, -(map[weekday] ?? 0));
    return { from, to: addCalendarDays(from, 6), label: "shu hafta" };
  }
  if (period === "month") {
    const from = `${today.slice(0, 8)}01`;
    const [year, month] = today.split("-").map(Number);
    const last = new Date(Date.UTC(year ?? 1970, month ?? 1, 0));
    const pad = (value: number) => String(value).padStart(2, "0");
    const to = `${last.getUTCFullYear()}-${pad(last.getUTCMonth() + 1)}-${pad(last.getUTCDate())}`;
    return { from, to, label: "shu oy" };
  }
  return { from: today, to: today, label: "bugun" };
}

function heardPrefix(language: DoctorCommandLanguage, transcript: string | undefined, voice: boolean): string {
  if (!voice || !transcript?.trim()) return "";
  return `${doctorCopy(language).heard(transcript.trim())}\n\n`;
}

export async function executeDoctorCommand(params: {
  prisma: PrismaClient;
  clinicId: string;
  parsed: DoctorCommandParse;
  voice: boolean;
  now?: Date;
}): Promise<DoctorCommandExecResult> {
  const language = params.parsed.language;
  const intent = normalizeIntent(params.parsed.intent);
  const copy = doctorCopy(language);
  const prefix = heardPrefix(language, params.parsed.transcript, params.voice);
  const missing = requiredMissing(params.parsed);
  if (params.parsed.intent === "clarify" || params.parsed.intent === "unknown") {
    return { kind: "reply", text: prefix + (params.parsed.reply || copy.unknown) };
  }
  if (missing.length) {
    return { kind: "reply", text: prefix + missingFieldsReply(language, missing) };
  }

  return withClinic(params.prisma, params.clinicId, async (tx) => {
    const { clinic, services, workingHours } = await loadClinicBundle(tx, params.clinicId);
    if (!clinic) {
      return { kind: "reply", text: prefix + copy.parseFailed };
    }
    const args = params.parsed.args;
    const today = tashkentYmd(params.now);

    if (intent === "schedule_lookup") {
      const fromYmd = args.date ?? today;
      const toYmd = args.dateTo ?? fromYmd;
      const from = tashkentDayBounds(fromYmd).from;
      const to = tashkentDayBounds(toYmd).to;
      const rows = await tx.appointment.findMany({
        where: { clinicId: params.clinicId, startsAt: { gte: from, lte: to } },
        include: {
          patient: { select: { fullName: true, phoneE164: true } },
          service: { select: { name: true } },
        },
        orderBy: { startsAt: "asc" },
      });
      if (!rows.length) return { kind: "reply", text: prefix + copy.noAppointments };
      const header =
        language === "ru"
          ? `Записи ${fromYmd}${toYmd !== fromYmd ? ` — ${toYmd}` : ""} (Ташкент):`
          : `Qabullar ${fromYmd}${toYmd !== fromYmd ? ` — ${toYmd}` : ""} (Toshkent):`;
      const lines = rows.map((row) => {
        const phone = row.patient.phoneE164 ?? (language === "ru" ? "телефона нет" : "telefon yo'q");
        const service = row.service?.name ?? (language === "ru" ? "услуга" : "xizmat");
        return `${formatWhen(row.startsAt)} — ${row.patient.fullName}, ${service}, ${statusLabel(language, row.status)}, ${phone}`;
      });
      return { kind: "reply", text: prefix + [header, ...lines].join("\n") };
    }

    if (intent === "free_slots") {
      const date = args.date ?? today;
      const service = matchService(services, args.serviceName, args.durationMinutes);
      const duration = args.durationMinutes ?? service?.durationMinutes ?? 30;
      const bounds = tashkentDayBounds(date);
      const appointments = await tx.appointment.findMany({
        where: {
          clinicId: params.clinicId,
          status: { in: [...ACTIVE_STATUSES] },
          startsAt: { gte: bounds.from, lte: bounds.to },
        },
      });
      const busy = appointments.map((row) => ({
        startMs: row.startsAt.getTime(),
        endMs: appointmentBlockEndMs({
          startsAt: row.startsAt,
          endsAt: row.endsAt,
          bufferMinutes: row.bufferMinutes || clinic.slotBufferMinutes,
          fallbackDurationMinutes: duration,
        }),
      }));
      const slots = generateSlots({
        dateYmd: date,
        durationMinutes: duration,
        bufferMinutes: clinic.slotBufferMinutes,
        workingHours,
        busy,
      });
      if (!slots.length) return { kind: "reply", text: prefix + copy.noSlots };
      const labels = slots.slice(0, 12).map((slot) => tashkentHm(new Date(slot.startAt)));
      const header =
        language === "ru"
          ? `Свободное время ${date} (${duration} мин):`
          : `Bo'sh vaqtlar ${date} (${duration} daq):`;
      return { kind: "reply", text: prefix + `${header}\n${labels.join(", ")}` };
    }

    if (intent === "patient_search") {
      const matches = await findPatients(tx, params.clinicId, {
        name: args.patientName ?? args.query,
        phone: args.phone ?? args.query,
      });
      if (!matches.length) return { kind: "reply", text: prefix + copy.noPatients };
      const lines: string[] = [];
      for (const patient of matches.slice(0, 5)) {
        const appointments = await tx.appointment.findMany({
          where: { clinicId: params.clinicId, patientId: patient.id },
          orderBy: { startsAt: "desc" },
          take: 8,
        });
        const now = new Date();
        const upcoming = appointments
          .filter((row) => row.startsAt >= now && row.status !== "cancelled")
          .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];
        const last = appointments.find((row) => row.startsAt < now);
        const notes = patient.medicalNotes?.trim() || (language === "ru" ? "заметок нет" : "izoh yo'q");
        lines.push(
          [
            patient.fullName,
            patient.phoneE164 ?? (language === "ru" ? "телефона нет" : "telefon yo'q"),
            notes,
            upcoming
              ? `${language === "ru" ? "следующая запись" : "keyingi qabul"}: ${formatWhen(upcoming.startsAt)}`
              : language === "ru"
                ? "следующей записи нет"
                : "keyingi qabul yo'q",
            last
              ? `${language === "ru" ? "последняя запись" : "oxirgi qabul"}: ${formatWhen(last.startsAt)}`
              : language === "ru"
                ? "прошлых записей нет"
                : "oldingi qabul yo'q",
          ].join("\n"),
        );
      }
      return { kind: "reply", text: prefix + lines.join("\n\n") };
    }

    if (params.parsed.intent === "conversations") {
      const rows = await tx.conversation.findMany({
        where: {
          clinicId: params.clinicId,
          status: { in: ["ai_active", "handed_off"] },
        },
        include: { patient: { select: { fullName: true } } },
        orderBy: { lastMessageAt: "desc" },
        take: 12,
      });
      const interesting = rows.filter(
        (row) => row.status === "handed_off" || row.unreadCount > 0,
      );
      const list = interesting.length ? interesting : rows.filter((row) => row.status === "handed_off");
      if (!list.length) return { kind: "reply", text: prefix + copy.noConversations };
      const header = language === "ru" ? "Чаты, которым нужно внимание:" : "E'tibor kerak bo'lgan chatlar:";
      const lines = list.map((row) => {
        const name = row.patient?.fullName ?? row.externalUserName ?? (language === "ru" ? "пациент" : "bemor");
        const state =
          row.status === "handed_off"
            ? language === "ru"
              ? "ИИ на паузе"
              : "AI pauza"
            : language === "ru"
              ? "активный"
              : "faol";
        return `${name} — ${state}`;
      });
      return { kind: "reply", text: prefix + [header, ...lines].join("\n") };
    }

    if (params.parsed.intent === "daily_summary") {
      const date = args.date ?? today;
      const bounds = tashkentDayBounds(date);
      const rows = await tx.appointment.findMany({
        where: { clinicId: params.clinicId, startsAt: { gte: bounds.from, lte: bounds.to } },
      });
      const counts = {
        total: rows.length,
        confirmed: rows.filter((row) => row.status === "confirmed").length,
        completed: rows.filter((row) => row.status === "completed").length,
        cancelled: rows.filter((row) => row.status === "cancelled").length,
        noShow: rows.filter((row) => row.status === "no_show").length,
      };
      const text =
        language === "ru"
          ? `Сводка ${date}: всего ${counts.total}, подтверждено ${counts.confirmed}, пришли ${counts.completed}, отменено ${counts.cancelled}, не пришли ${counts.noShow}.`
          : `Xulosa ${date}: jami ${counts.total}, tasdiqlangan ${counts.confirmed}, keldi ${counts.completed}, bekor ${counts.cancelled}, kelmadi ${counts.noShow}.`;
      return { kind: "reply", text: prefix + text };
    }

    if (params.parsed.intent === "create_appointment") {
      const service = matchService(services, args.serviceName, args.durationMinutes);
      if (!service) {
        return {
          kind: "reply",
          text: prefix + (language === "ru" ? "Сначала добавьте услугу в кабинете." : "Avval kabinetga xizmat qo'shing."),
        };
      }
      const startsAt = tashkentDateTime(args.date!, args.time!);
      const phoneResult = args.phone ? normalizeAiBookingPhone(args.phone) : null;
      if (args.phone && phoneResult && !phoneResult.ok) {
        return {
          kind: "reply",
          text:
            prefix +
            (language === "ru"
              ? "Телефон неполный. Пришлите номер ещё раз, например +998 90 123 45 67."
              : "Telefon to'liq emas. Raqamni qayta yuboring, masalan +998 90 123 45 67."),
        };
      }
      const phoneE164 = phoneResult?.ok ? phoneResult.phone : null;
      let patient: Awaited<ReturnType<typeof findPatients>>[number] | null = null;
      if (phoneE164) {
        const rows = await tx.patient.findMany({
          where: { clinicId: params.clinicId, phoneE164, mergedIntoId: null },
        });
        const onPhone = rows.filter(
          (row) => row.phoneE164 === phoneE164 && row.mergedIntoId == null,
        );
        const selected = selectPatientByPhoneAndName(onPhone, {
          phoneE164,
          patientName: args.patientName ?? "",
        });
        if (selected.kind === "ambiguous") {
          const names = selected.names.slice(0, 5).join(", ");
          return {
            kind: "reply",
            text:
              prefix +
              (language === "ru"
                ? `На этом номере несколько пациентов: ${names}. Уточните полное имя.`
                : `Bu raqamda bir nechta bemor bor: ${names}. To'liq ismni yozing.`),
          };
        }
        patient = selected.kind === "match" ? selected.patient : null;
      } else {
        const matches = await findPatients(tx, params.clinicId, {
          name: args.patientName,
        });
        if (matches.length > 1) {
          const names = matches.slice(0, 5).map((row) => row.fullName).join(", ");
          return {
            kind: "reply",
            text:
              prefix +
              (language === "ru"
                ? `Несколько пациентов: ${names}. Уточните имя или телефон.`
                : `Bir nechta bemor topildi: ${names}. Ism yoki telefonni aniqlashtiring.`),
          };
        }
        patient = matches[0] ?? null;
      }
      const conflict = await hasConflict(
        tx,
        params.clinicId,
        startsAt,
        service.durationMinutes,
        clinic.slotBufferMinutes,
      );
      const summary = [
        language === "ru" ? "Новая запись:" : "Yangi qabul:",
        `${language === "ru" ? "Пациент" : "Bemor"}: ${patient?.fullName ?? args.patientName}`,
        `${language === "ru" ? "Телефон" : "Telefon"}: ${phoneE164 ?? patient?.phoneE164 ?? (language === "ru" ? "не указан" : "ko'rsatilmagan")}`,
        `${language === "ru" ? "Услуга" : "Xizmat"}: ${service.name}`,
        `${language === "ru" ? "Время" : "Vaqt"}: ${formatWhen(startsAt)} (${language === "ru" ? "Ташкент" : "Toshkent"})`,
        patient ? "" : language === "ru" ? "Пациент будет создан." : "Yangi bemor yaratiladi.",
        conflict ? copy.conflictWarn : "",
      ]
        .filter(Boolean)
        .join("\n");
      return {
        kind: "confirm",
        text: prefix + summary,
        payload: {
          language,
          transcript: params.parsed.transcript,
          intent: "create_appointment",
          summary,
          createAppointment: {
            patientId: patient?.id ?? null,
            patientName: patient?.fullName ?? args.patientName!,
            phoneE164: phoneE164 ?? patient?.phoneE164 ?? null,
            serviceId: service.id,
            startsAt: startsAt.toISOString(),
            conflict,
          },
        },
      };
    }

    if (params.parsed.intent === "reschedule_appointment") {
      const matches = await findAppointments(tx, params.clinicId, {
        name: args.patientName ?? args.query,
        date: args.date,
        time: args.time,
      });
      if (!matches.length) {
        return {
          kind: "reply",
          text: prefix + (language === "ru" ? "Запись не найдена." : "Qabul topilmadi."),
        };
      }
      if (matches.length > 1) {
        return {
          kind: "reply",
          text:
            prefix +
            (language === "ru"
              ? "Несколько записей. Уточните дату или время."
              : "Bir nechta qabul topildi. Sana yoki vaqtni aniqlashtiring."),
        };
      }
      const appointment = matches[0]!;
      const newDate = args.newDate ?? args.date!;
      const newTime = args.newTime ?? args.time!;
      const startsAt = tashkentDateTime(newDate, newTime);
      const duration =
        appointment.service?.durationMinutes ??
        Math.max(1, Math.round(((appointment.endsAt?.getTime() ?? startsAt.getTime()) - appointment.startsAt.getTime()) / 60_000) || 30);
      const conflict = await hasConflict(
        tx,
        params.clinicId,
        startsAt,
        duration,
        clinic.slotBufferMinutes,
        appointment.id,
      );
      const summary = [
        language === "ru" ? "Перенос записи:" : "Qabulni ko'chirish:",
        `${appointment.patient.fullName}`,
        `${formatWhen(appointment.startsAt)} → ${formatWhen(startsAt)}`,
        conflict ? copy.conflictWarn : "",
      ]
        .filter(Boolean)
        .join("\n");
      return {
        kind: "confirm",
        text: prefix + summary,
        payload: {
          language,
          transcript: params.parsed.transcript,
          intent: "reschedule_appointment",
          summary,
          rescheduleAppointment: {
            appointmentId: appointment.id,
            startsAt: startsAt.toISOString(),
            conflict,
          },
        },
      };
    }

    if (params.parsed.intent === "cancel_appointment" || params.parsed.intent === "update_appointment_status") {
      const matches = await findAppointments(tx, params.clinicId, {
        name: args.patientName ?? args.query,
        date: args.date,
        time: args.time,
      });
      if (!matches.length) {
        return {
          kind: "reply",
          text: prefix + (language === "ru" ? "Запись не найдена." : "Qabul topilmadi."),
        };
      }
      if (matches.length > 1) {
        return {
          kind: "reply",
          text:
            prefix +
            (language === "ru"
              ? "Несколько записей. Уточните дату или время."
              : "Bir nechta qabul topildi. Sana yoki vaqtni aniqlashtiring."),
        };
      }
      const appointment = matches[0]!;
      if (params.parsed.intent === "cancel_appointment") {
        const summary = [
          language === "ru" ? "Отмена записи:" : "Qabulni bekor qilish:",
          `${appointment.patient.fullName} — ${formatWhen(appointment.startsAt)}`,
        ].join("\n");
        return {
          kind: "confirm",
          text: prefix + summary,
          payload: {
            language,
            transcript: params.parsed.transcript,
            intent: "cancel_appointment",
            summary,
            cancelAppointment: { appointmentId: appointment.id },
          },
        };
      }
      const status = args.status!;
      const summary = [
        language === "ru" ? "Статус записи:" : "Qabul holati:",
        `${appointment.patient.fullName} — ${formatWhen(appointment.startsAt)}`,
        `${statusLabel(language, appointment.status)} → ${statusLabel(language, status)}`,
      ].join("\n");
      return {
        kind: "confirm",
        text: prefix + summary,
        payload: {
          language,
          transcript: params.parsed.transcript,
          intent: "update_appointment_status",
          summary,
          updateAppointmentStatus: { appointmentId: appointment.id, status },
        },
      };
    }

    if (intent === "upsert_patient") {
      const phoneResult = args.phone ? normalizeAiBookingPhone(args.phone) : null;
      if (args.phone && phoneResult && !phoneResult.ok) {
        return {
          kind: "reply",
          text:
            prefix +
            (language === "ru"
              ? "Телефон неполный. Пришлите номер ещё раз."
              : "Telefon to'liq emas. Raqamni qayta yuboring."),
        };
      }
      const phoneE164 = phoneResult?.ok ? phoneResult.phone : null;
      const matches = await findPatients(tx, params.clinicId, {
        name: args.patientName,
        phone: phoneE164 ?? undefined,
      });
      const patient = matches[0] ?? null;
      const summary = [
        patient
          ? language === "ru"
            ? "Обновление пациента:"
            : "Bemorni yangilash:"
          : language === "ru"
            ? "Новый пациент:"
            : "Yangi bemor:",
        `${language === "ru" ? "Имя" : "Ism"}: ${args.patientName}`,
        `${language === "ru" ? "Телефон" : "Telefon"}: ${phoneE164 ?? patient?.phoneE164 ?? (language === "ru" ? "не указан" : "ko'rsatilmagan")}`,
        args.notes ? `${language === "ru" ? "Заметка" : "Izoh"}: ${args.notes}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return {
        kind: "confirm",
        text: prefix + summary,
        payload: {
          language,
          transcript: params.parsed.transcript,
          intent: "upsert_patient",
          summary,
          upsertPatient: {
            patientId: patient?.id ?? null,
            patientName: args.patientName!,
            phoneE164: phoneE164 ?? patient?.phoneE164 ?? null,
            notes: args.notes ?? null,
          },
        },
      };
    }

    if (params.parsed.intent === "pause_ai" || params.parsed.intent === "resume_ai") {
      const patients = await findPatients(tx, params.clinicId, {
        name: args.patientName ?? args.query,
        phone: args.phone,
      });
      const conversations = await tx.conversation.findMany({
        where: {
          clinicId: params.clinicId,
          ...(patients.length ? { patientId: { in: patients.map((row) => row.id) } } : {}),
        },
        include: { patient: { select: { fullName: true } } },
        orderBy: { lastMessageAt: "desc" },
        take: 20,
      });
      const named = conversations.filter((row) => {
        const name = row.patient?.fullName ?? row.externalUserName ?? "";
        return args.patientName || args.query ? namesMatch(name, args.patientName ?? args.query ?? "") : true;
      });
      if (!named.length) {
        return {
          kind: "reply",
          text: prefix + (language === "ru" ? "Чат не найден." : "Chat topilmadi."),
        };
      }
      if (named.length > 1) {
        return {
          kind: "reply",
          text:
            prefix +
            (language === "ru"
              ? "Несколько чатов. Уточните имя пациента."
              : "Bir nechta chat topildi. Bemor ismini aniqlashtiring."),
        };
      }
      const conversation = named[0]!;
      const pause = params.parsed.intent === "pause_ai";
      const name = conversation.patient?.fullName ?? conversation.externalUserName ?? "";
      const summary = pause
        ? language === "ru"
          ? `Поставить ИИ на паузу: ${name}`
          : `AI ni pauza qilish: ${name}`
        : language === "ru"
          ? `Включить ИИ: ${name}`
          : `AI ni yoqish: ${name}`;
      return {
        kind: "confirm",
        text: prefix + summary,
        payload: {
          language,
          transcript: params.parsed.transcript,
          intent: params.parsed.intent,
          summary,
          conversationToggle: { conversationId: conversation.id, pause },
        },
      };
    }

    if (intent === "revenue_report") {
      const period = args.period ?? (args.dateTo ? undefined : "today");
      const boundsYmd = periodBounds(period, args.date ?? tashkentYmd(params.now));
      const from = tashkentDayBounds(boundsYmd.from).from;
      const to = tashkentDayBounds(args.dateTo ?? boundsYmd.to).to;
      const rows = await tx.appointment.findMany({
        where: { clinicId: params.clinicId, startsAt: { gte: from, lte: to } },
      });
      const paid = rows.reduce((sum, row) => sum + (row.paidAmountUzs ?? 0), 0);
      const debt = rows.reduce((sum, row) => sum + (row.debtAmountUzs ?? 0), 0);
      const completed = rows.filter((row) => row.status === "completed").length;
      const text =
        language === "ru"
          ? `Касса ${boundsYmd.label}: ${formatUzsAmount(paid)}. Долг: ${formatUzsAmount(debt)}. Записей: ${rows.length}, пришли ${completed}.`
          : `Kassa ${boundsYmd.label}: ${formatUzsAmount(paid)}. Qarz: ${formatUzsAmount(debt)}. Qabullar: ${rows.length}, keldi ${completed}.`;
      return { kind: "reply", text: prefix + text };
    }

    if (intent === "debtors_list") {
      const rows = await tx.appointment.findMany({
        where: {
          clinicId: params.clinicId,
          debtAmountUzs: { gt: 0 },
          status: { not: "cancelled" },
        },
        include: {
          patient: { select: { fullName: true, phoneE164: true } },
          service: { select: { name: true } },
        },
        orderBy: { debtAmountUzs: "desc" },
        take: 20,
      });
      if (!rows.length) {
        return {
          kind: "reply",
          text: prefix + (language === "ru" ? "Должников нет." : "Qarzdorlar yo'q."),
        };
      }
      const header = language === "ru" ? "Должники:" : "Qarzdorlar:";
      const lines = rows.map((row) => {
        const service = row.service?.name ?? (language === "ru" ? "услуга" : "xizmat");
        return `${row.patient.fullName} — ${formatWhen(row.startsAt)}, ${service}, ${formatUzsAmount(row.debtAmountUzs)}`;
      });
      return { kind: "reply", text: prefix + [header, ...lines].join("\n") };
    }

    if (params.parsed.intent === "complete_visit") {
      const extracted = extractCheckoutAmounts(params.parsed.transcript || "");
      const paid =
        resolveAmount(args.paidAmountUzs, extracted.paidAmountUzs) ??
        parseUzsAmount(args.query) ??
        0;
      const debt = resolveAmount(args.debtAmountUzs, extracted.debtAmountUzs) ?? 0;
      const note = args.clinicalNote ?? args.notes ?? null;
      const picked = await findVisitAppointment(tx, params.clinicId, {
        name: args.patientName ?? args.query,
        date: args.date,
        time: args.time,
      });
      if (!picked.appointment && picked.matches.length > 1) {
        return {
          kind: "reply",
          text:
            prefix +
            (language === "ru"
              ? "Несколько записей. Уточните дату или время."
              : "Bir nechta qabul topildi. Sana yoki vaqtni aniqlashtiring."),
        };
      }
      if (!picked.appointment) {
        return {
          kind: "reply",
          text: prefix + (language === "ru" ? "Запись не найдена." : "Qabul topilmadi."),
        };
      }
      const appointment = picked.appointment;
      const summary = [
        language === "ru" ? "Закрытие приёма:" : "Qabulni yakunlash:",
        `${appointment.patient.fullName} — ${formatWhen(appointment.startsAt)}`,
        `${language === "ru" ? "Оплачено" : "To'langan"}: ${formatUzsAmount(paid)}`,
        `${language === "ru" ? "Долг" : "Qarz"}: ${formatUzsAmount(debt)}`,
        note ? `${language === "ru" ? "Заметка" : "Izoh"}: ${note}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return {
        kind: "confirm",
        text: prefix + summary,
        payload: {
          language,
          transcript: params.parsed.transcript,
          intent: "complete_visit",
          summary,
          completeVisit: {
            appointmentId: appointment.id,
            paidAmountUzs: paid,
            debtAmountUzs: debt,
            clinicalNote: note,
          },
        },
      };
    }

    if (params.parsed.intent === "settle_debt") {
      const extracted = extractCheckoutAmounts(params.parsed.transcript || "");
      const picked = await findVisitAppointment(
        tx,
        params.clinicId,
        {
          name: args.patientName ?? args.query,
          date: args.date,
          time: args.time,
        },
        true,
      );
      if (!picked.appointment && picked.matches.length > 1) {
        return {
          kind: "reply",
          text:
            prefix +
            (language === "ru"
              ? "Несколько записей. Уточните дату или время."
              : "Bir nechta qabul topildi. Sana yoki vaqtni aniqlashtiring."),
        };
      }
      if (!picked.appointment) {
        return {
          kind: "reply",
          text: prefix + (language === "ru" ? "Запись не найдена." : "Qabul topilmadi."),
        };
      }
      const appointment = picked.appointment;
      const remaining = appointment.debtAmountUzs ?? 0;
      if (remaining <= 0) {
        return {
          kind: "reply",
          text: prefix + (language === "ru" ? "У этой записи нет долга." : "Bu qabulda qarz yo'q."),
        };
      }
      const amount =
        resolveAmount(args.settleAmountUzs, extracted.settleAmountUzs) ??
        resolveAmount(args.paidAmountUzs, extracted.paidAmountUzs) ??
        remaining;
      const pay = Math.min(remaining, Math.max(0, amount));
      const summary = [
        language === "ru" ? "Погашение долга:" : "Qarzni yopish:",
        `${appointment.patient.fullName} — ${formatWhen(appointment.startsAt)}`,
        `${language === "ru" ? "Сейчас долг" : "Hozirgi qarz"}: ${formatUzsAmount(remaining)}`,
        `${language === "ru" ? "Оплата" : "To'lov"}: ${formatUzsAmount(pay)}`,
      ].join("\n");
      return {
        kind: "confirm",
        text: prefix + summary,
        payload: {
          language,
          transcript: params.parsed.transcript,
          intent: "settle_debt",
          summary,
          settleDebt: { appointmentId: appointment.id, amountUzs: pay },
        },
      };
    }

    if (intent === "get_patient_summary") {
      const matches = await findPatients(tx, params.clinicId, {
        name: args.patientName ?? args.query,
        phone: args.phone ?? args.query,
      });
      if (!matches.length) return { kind: "reply", text: prefix + copy.noPatients };
      if (matches.length > 1) {
        return {
          kind: "reply",
          text: prefix + (language === "ru"
            ? "Несколько пациентов найдены. Уточните фамилию или последние цифры телефона."
            : "Bir nechta bemor topildi. Familiya yoki telefonning oxirgi raqamlarini ayting."),
        };
      }
      const patient = matches[0];
      const [appointments, debts] = await Promise.all([
        tx.appointment.findMany({
          where: { clinicId: params.clinicId, patientId: patient.id },
          orderBy: { startsAt: "desc" },
          take: 5,
        }),
        tx.appointment.aggregate({
          where: { clinicId: params.clinicId, patientId: patient.id, debtAmountUzs: { gt: 0 } },
          _sum: { debtAmountUzs: true },
        }),
      ]);
      const lines = [
        `${patient.fullName}`,
        `${language === "ru" ? "Долг" : "Qarz"}: ${formatUzsAmount(debts._sum.debtAmountUzs ?? 0)}`,
        ...appointments.map((row) => `${formatWhen(row.startsAt)} — ${statusLabel(language, row.status)}`),
      ];
      return { kind: "reply", text: prefix + lines.join("\n") };
    }

    if (intent === "add_payment") {
      const amount = resolveAmount(args.paidAmountUzs, extractCheckoutAmounts(params.parsed.transcript || "").paidAmountUzs);
      if (!amount || amount <= 0) {
        return { kind: "reply", text: prefix + (language === "ru" ? "Укажите сумму платежа." : "To'lov summasini ko'rsating.") };
      }
      const picked = await findVisitAppointment(tx, params.clinicId, {
        name: args.patientName,
        phone: args.phone ?? (args.patientName ? undefined : args.query),
        date: args.date,
        time: args.time,
      });
      if (!picked.appointment && picked.matches.length > 1) {
        return { kind: "reply", text: prefix + (language === "ru" ? "Несколько записей. Уточните дату или время." : "Bir nechta qabul topildi. Sana yoki vaqtni aniqlashtiring.") };
      }
      if (!picked.appointment) {
        return { kind: "reply", text: prefix + (language === "ru" ? "Запись не найдена." : "Qabul topilmadi.") };
      }
      const summary = [
        language === "ru" ? "Добавление оплаты:" : "To'lov qo'shish:",
        `${picked.appointment.patient.fullName} — ${formatWhen(picked.appointment.startsAt)}`,
        `${language === "ru" ? "Сумма" : "Summa"}: ${formatUzsAmount(amount)}`,
      ].join("\n");
      return {
        kind: "confirm",
        text: prefix + summary,
        payload: {
          language,
          transcript: params.parsed.transcript,
          intent: "add_payment",
          summary,
          addPayment: { appointmentId: picked.appointment.id, amountUzs: amount },
        },
      };
    }

    if (params.parsed.intent === "get_recall_tasks") {
      const rows = await tx.recallTask.findMany({
        where: { clinicId: params.clinicId, status: { in: ["pending", "awaiting_approval", "approved", "sent", "responded"] } },
        include: { patient: { select: { fullName: true } } },
        orderBy: { scheduledAt: "asc" },
        take: 20,
      });
      if (!rows.length) return { kind: "reply", text: prefix + (language === "ru" ? "Активных Recall-задач нет." : "Faol Recall vazifalari yo'q.") };
      const lines = rows.map((row) => `${row.patient.fullName} — ${row.reason} — ${row.status}`);
      return { kind: "reply", text: prefix + (language === "ru" ? "Recall-задачи:\n" : "Recall vazifalari:\n") + lines.join("\n") };
    }

    if (params.parsed.intent === "get_waitlist") {
      const rows = await tx.waitlistEntry.findMany({
        where: { clinicId: params.clinicId, status: { in: ["waiting", "eligible", "offered"] } },
        include: { patient: { select: { fullName: true } } },
        orderBy: [{ priority: "desc" }, { createdAt: "asc" }],
        take: 20,
      });
      if (!rows.length) return { kind: "reply", text: prefix + (language === "ru" ? "Клиентов в очереди нет." : "Kutish ro'yxatida bemor yo'q.") };
      const lines = rows.map((row) => `${row.patient.fullName} — ${row.durationMinutes} daq — ${row.status}`);
      return { kind: "reply", text: prefix + (language === "ru" ? "Очередь:\n" : "Kutish ro'yxati:\n") + lines.join("\n") };
    }

    if (params.parsed.intent === "get_action_history") {
      const rows = await tx.voiceActionHistory.findMany({
        where: { clinicId: params.clinicId },
        orderBy: { createdAt: "desc" },
        take: 10,
      });
      if (!rows.length) return { kind: "reply", text: prefix + (language === "ru" ? "История действий пуста." : "Amal tarixi bo'sh.") };
      const lines = rows.map((row) => `${row.intent} — ${row.executionStatus}`);
      return { kind: "reply", text: prefix + (language === "ru" ? "Последние действия:\n" : "Oxirgi amallar:\n") + lines.join("\n") };
    }

    return { kind: "reply", text: prefix + copy.unknown };
  });
}

export async function applyDoctorPendingPayload(params: {
  prisma: PrismaClient;
  clinicId: string;
  userId: string;
  payload: DoctorPendingPayload;
}): Promise<{ ok: boolean; text: string }> {
  const language = params.payload.language;
  const text = await withClinic(params.prisma, params.clinicId, async (tx) => {
    if (params.payload.createAppointment) {
      const item = params.payload.createAppointment;
      const [service, clinic] = await Promise.all([
        tx.service.findFirst({ where: { id: item.serviceId, clinicId: params.clinicId, isActive: true } }),
        tx.clinic.findFirst({ where: { id: params.clinicId } }),
      ]);
      if (!service || !clinic) {
        return language === "ru" ? "Услуга не найдена." : "Xizmat topilmadi.";
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${params.clinicId}))`;
      const startsAt = new Date(item.startsAt);
      const conflict = await hasConflict(
        tx,
        params.clinicId,
        startsAt,
        service.durationMinutes,
        clinic.slotBufferMinutes,
      );
      if (conflict) {
        return language === "ru"
          ? "Это время уже занято. Выберите другой слот."
          : "Bu vaqt band. Boshqa vaqt tanlang.";
      }
      let patientId = item.patientId;
      if (!patientId) {
        const created = await tx.patient.create({
          data: {
            clinicId: params.clinicId,
            fullName: item.patientName,
            phoneE164: item.phoneE164,
          },
        });
        patientId = created.id;
        await tx.auditLog.create({
          data: {
            clinicId: params.clinicId,
            actorType: "doctor",
            actorId: params.userId,
            action: "patient.create",
            entityType: "patient",
            entityId: created.id,
          },
        });
      }
      const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000);
      const appointment = await tx.appointment.create({
        data: {
          clinicId: params.clinicId,
          patientId,
          serviceId: service.id,
          startsAt,
          endsAt,
          bufferMinutes: clinic.slotBufferMinutes,
          status: "scheduled",
          source: "manual",
          createdBy: params.userId,
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId: params.clinicId,
          actorType: "doctor",
          actorId: params.userId,
          action: "appointment.create",
          entityType: "appointment",
          entityId: appointment.id,
        },
      });
      return language === "ru" ? "Запись создана." : "Qabul yozildi.";
    }

    if (params.payload.rescheduleAppointment) {
      const item = params.payload.rescheduleAppointment;
      const existing = await tx.appointment.findFirst({
        where: { id: item.appointmentId, clinicId: params.clinicId },
        include: { service: { select: { durationMinutes: true } } },
      });
      const clinic = await tx.clinic.findFirst({ where: { id: params.clinicId } });
      if (!existing || !clinic) {
        return language === "ru" ? "Запись не найдена." : "Qabul topilmadi.";
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${params.clinicId}))`;
      const startsAt = new Date(item.startsAt);
      const duration =
        existing.service?.durationMinutes ??
        Math.max(
          1,
          Math.round(((existing.endsAt?.getTime() ?? existing.startsAt.getTime()) - existing.startsAt.getTime()) / 60_000) ||
            30,
        );
      const conflict = await hasConflict(
        tx,
        params.clinicId,
        startsAt,
        duration,
        clinic.slotBufferMinutes,
        existing.id,
      );
      if (conflict) {
        return language === "ru"
          ? "Это время уже занято. Выберите другой слот."
          : "Bu vaqt band. Boshqa vaqt tanlang.";
      }
      await tx.appointment.update({
        where: { id: existing.id },
        data: {
          startsAt,
          endsAt: new Date(startsAt.getTime() + duration * 60_000),
          bufferMinutes: clinic.slotBufferMinutes,
        },
      });
      await tx.outboxEvent.create({
        data: {
          clinicId: params.clinicId,
          type: "slot.available",
          payload: {
            appointmentId: existing.id,
            patientId: existing.patientId,
            slotStart: existing.startsAt.toISOString(),
            slotEnd: (existing.endsAt ?? existing.startsAt).toISOString(),
            serviceId: existing.serviceId,
            reason: "appointment.rescheduled",
            newSlotStart: startsAt.toISOString(),
          },
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId: params.clinicId,
          actorType: "doctor",
          actorId: params.userId,
          action: "appointment.update",
          entityType: "appointment",
          entityId: existing.id,
        },
      });
      return language === "ru" ? "Запись перенесена." : "Qabul ko'chirildi.";
    }

    if (params.payload.cancelAppointment) {
      const existing = await tx.appointment.findFirst({
        where: { id: params.payload.cancelAppointment.appointmentId, clinicId: params.clinicId },
      });
      if (!existing) return language === "ru" ? "Запись не найдена." : "Qabul topilmadi.";
      await tx.appointment.update({
        where: { id: existing.id },
        data: { status: "cancelled" },
      });
      await tx.auditLog.create({
        data: {
          clinicId: params.clinicId,
          actorType: "doctor",
          actorId: params.userId,
          action: "appointment.status",
          entityType: "appointment",
          entityId: existing.id,
          metadata: { status: "cancelled" },
        },
      });
      await tx.outboxEvent.create({
        data: {
          clinicId: params.clinicId,
          type: "slot.available",
          payload: {
            appointmentId: existing.id,
            patientId: existing.patientId,
            slotStart: existing.startsAt.toISOString(),
            slotEnd: (existing.endsAt ?? existing.startsAt).toISOString(),
            serviceId: existing.serviceId,
            reason: "appointment.cancelled",
          },
        },
      });
      return language === "ru" ? "Запись отменена." : "Qabul bekor qilindi.";
    }

    if (params.payload.updateAppointmentStatus) {
      const item = params.payload.updateAppointmentStatus;
      const existing = await tx.appointment.findFirst({
        where: { id: item.appointmentId, clinicId: params.clinicId },
      });
      if (!existing) return language === "ru" ? "Запись не найдена." : "Qabul topilmadi.";
      await tx.appointment.update({
        where: { id: existing.id },
        data: {
          status: item.status,
          cancelledReason: item.status === "cancelled" ? existing.cancelledReason : null,
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId: params.clinicId,
          actorType: "doctor",
          actorId: params.userId,
          action: "appointment.status",
          entityType: "appointment",
          entityId: existing.id,
          metadata: { status: item.status },
        },
      });
      return language === "ru" ? "Статус обновлён." : "Holat yangilandi.";
    }

    if (params.payload.upsertPatient) {
      const item = params.payload.upsertPatient;
      if (item.patientId) {
        await tx.patient.update({
          where: { id: item.patientId },
          data: {
            fullName: item.patientName,
            phoneE164: item.phoneE164 ?? undefined,
            medicalNotes: item.notes ?? undefined,
          },
        });
        await tx.auditLog.create({
          data: {
            clinicId: params.clinicId,
            actorType: "doctor",
            actorId: params.userId,
            action: "patient.update",
            entityType: "patient",
            entityId: item.patientId,
          },
        });
        return language === "ru" ? "Пациент обновлён." : "Bemor yangilandi.";
      }
      const created = await tx.patient.create({
        data: {
          clinicId: params.clinicId,
          fullName: item.patientName,
          phoneE164: item.phoneE164,
          medicalNotes: item.notes,
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId: params.clinicId,
          actorType: "doctor",
          actorId: params.userId,
          action: "patient.create",
          entityType: "patient",
          entityId: created.id,
        },
      });
      return language === "ru" ? "Пациент добавлен." : "Bemor qo'shildi.";
    }

    if (params.payload.conversationToggle) {
      const item = params.payload.conversationToggle;
      const existing = await tx.conversation.findFirst({
        where: { id: item.conversationId, clinicId: params.clinicId },
      });
      if (!existing) return language === "ru" ? "Чат не найден." : "Chat topilmadi.";
      await tx.conversation.update({
        where: { id: existing.id },
        data: item.pause
          ? {
              status: "handed_off",
              handoffReason: existing.handoffReason ?? "AI pauza",
              handoffAt: new Date(),
            }
          : { status: "ai_active", handoffReason: null, handoffAt: null },
      });
      await tx.auditLog.create({
        data: {
          clinicId: params.clinicId,
          actorType: "doctor",
          actorId: params.userId,
          action: item.pause ? "conversation.handoff" : "conversation.resume",
          entityType: "conversation",
          entityId: existing.id,
        },
      });
      return item.pause
        ? language === "ru"
          ? "ИИ на паузе."
          : "AI pauza qilindi."
        : language === "ru"
          ? "ИИ включён."
          : "AI yoqildi.";
    }

    if (params.payload.completeVisit) {
      const item = params.payload.completeVisit;
      const existing = await tx.appointment.findFirst({
        where: { id: item.appointmentId, clinicId: params.clinicId },
      });
      if (!existing) return language === "ru" ? "Запись не найдена." : "Qabul topilmadi.";
      await tx.appointment.update({
        where: { id: existing.id },
        data: {
          status: "completed",
          paidAmountUzs: item.paidAmountUzs,
          debtAmountUzs: item.debtAmountUzs,
          clinicalNote: item.clinicalNote,
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId: params.clinicId,
          actorType: "doctor",
          actorId: params.userId,
          action: "appointment.checkout",
          entityType: "appointment",
          entityId: existing.id,
          metadata: {
            paidAmountUzs: item.paidAmountUzs,
            debtAmountUzs: item.debtAmountUzs,
          },
        },
      });
      return language === "ru" ? "Приём закрыт." : "Qabul yakunlandi.";
    }

    if (params.payload.addPayment) {
      const item = params.payload.addPayment;
      const existing = await tx.appointment.findFirst({
        where: { id: item.appointmentId, clinicId: params.clinicId },
      });
      if (!existing) return language === "ru" ? "Запись не найдена." : "Qabul topilmadi.";
      const paymentAmount = Math.max(1, item.amountUzs);
      await tx.$executeRaw`
        UPDATE appointments
        SET paid_amount_uzs = paid_amount_uzs + ${paymentAmount},
            debt_amount_uzs = GREATEST(0, debt_amount_uzs - ${paymentAmount}),
            updated_at = NOW()
        WHERE id = ${existing.id} AND clinic_id = ${params.clinicId}
      `;
      await tx.auditLog.create({
        data: {
          clinicId: params.clinicId,
          actorType: "doctor",
          actorId: params.userId,
          action: "appointment.settle_debt",
          entityType: "appointment",
          entityId: existing.id,
          metadata: { amountUzs: paymentAmount },
        },
      });
      return language === "ru" ? "Оплата добавлена." : "To'lov qo'shildi.";
    }

    if (params.payload.settleDebt) {
      const item = params.payload.settleDebt;
      const existing = await tx.appointment.findFirst({
        where: { id: item.appointmentId, clinicId: params.clinicId },
      });
      if (!existing) return language === "ru" ? "Запись не найдена." : "Qabul topilmadi.";
      const pay = Math.min(existing.debtAmountUzs, Math.max(0, item.amountUzs));
      await tx.$executeRaw`
        UPDATE appointments
        SET paid_amount_uzs = paid_amount_uzs + LEAST(debt_amount_uzs, ${pay}),
            debt_amount_uzs = GREATEST(0, debt_amount_uzs - ${pay}),
            updated_at = NOW()
        WHERE id = ${existing.id} AND clinic_id = ${params.clinicId}
      `;
      await tx.auditLog.create({
        data: {
          clinicId: params.clinicId,
          actorType: "doctor",
          actorId: params.userId,
          action: "appointment.settle_debt",
          entityType: "appointment",
          entityId: existing.id,
          metadata: { amountUzs: pay },
        },
      });
      return language === "ru" ? "Долг обновлён." : "Qarz yangilandi.";
    }

    return language === "ru" ? "Действие не выполнено." : "Amal bajarilmadi.";
  });
  const failed =
    text.includes("topilmadi") ||
    text.includes("band") ||
    text.includes("bajarilmadi") ||
    text.includes("не найден") ||
    text.includes("занято") ||
    text.includes("не выполнено");
  return { ok: !failed, text };
}

export { addCalendarDays };
