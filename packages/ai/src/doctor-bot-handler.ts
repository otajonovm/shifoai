import { withClinic, type PrismaClient } from "@shifoai/db";
import {
  isTodayCommand,
  parseDoctorBotCallback,
  parseDoctorBotUpdate,
  startPayload,
  hashTelegramLinkToken,
} from "./doctor-bot.js";
import {
  answerDoctorCallbackQuery,
  doctorBotTokenFromEnv,
  doctorMiniAppKeyboard,
  editDoctorTelegramMessage,
  sendDoctorTelegramMessage,
  setDoctorChatMenuButton,
  webAppUrlFromEnv,
} from "./doctor-telegram.js";

const UNLINKED_START =
  "ShifoAI hisobingiz hali ulanmagan. Veb-panelda Sozlamalar → «Shifokor botini ulash» ni bosing.";

type ConsumeRow = { clinic_id: string; user_id: string; clinic_name: string };
type ResolveRow = {
  user_id: string;
  clinic_id: string;
  role: string;
  telegram_chat_id: bigint | null;
};

function tashkentDayBounds(now = new Date()): { from: Date; to: Date; label: string } {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return {
    from: new Date(`${ymd}T00:00:00+05:00`),
    to: new Date(`${ymd}T23:59:59.999+05:00`),
    label: ymd,
  };
}

function formatHm(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tashkent",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

async function resolveDoctor(prisma: PrismaClient, telegramUserId: number): Promise<ResolveRow | null> {
  const rows = await prisma.$queryRaw<ResolveRow[]>`
    SELECT * FROM resolve_doctor_by_tg_id(${BigInt(telegramUserId)})
  `;
  return rows[0] ?? null;
}

export async function handleDoctorBotUpdate(params: {
  prisma: PrismaClient;
  update: unknown;
  token?: string | null;
  webAppUrl?: string;
  fetchFn?: typeof fetch;
}): Promise<void> {
  const update = parseDoctorBotUpdate(params.update);
  if (!update) return;

  const token = params.token ?? doctorBotTokenFromEnv();
  const webAppUrl = params.webAppUrl ?? webAppUrlFromEnv();
  const fetchFn = params.fetchFn;
  const send = (chatId: string, text: string, replyMarkup?: ReturnType<typeof doctorMiniAppKeyboard>) =>
    sendDoctorTelegramMessage({ token, chatId, text, replyMarkup, fetchFn });

  if (update.callback_query) {
    await handleCallback({
      prisma: params.prisma,
      token,
      webAppUrl,
      fetchFn,
      callback: update.callback_query,
    });
    return;
  }

  const message = update.message;
  if (!message?.from || !message.chat) return;
  const chatId = String(message.chat.id);
  const telegramUserId = message.from.id;
  const payload = startPayload(message.text);

  if (payload !== null) {
    if (payload.startsWith("link_")) {
      await handleLinkStart({
        prisma: params.prisma,
        token,
        webAppUrl,
        fetchFn,
        chatId,
        telegramUserId,
        rawToken: payload,
      });
      return;
    }

    const doctor = await resolveDoctor(params.prisma, telegramUserId);
    if (!doctor) {
      await send(chatId, UNLINKED_START);
      return;
    }
    await setDoctorChatMenuButton({ token, chatId, webAppUrl: `${webAppUrl}/`, fetchFn });
    await send(
      chatId,
      "Assalomu alaykum. ShifoAI kabineti tayyor.",
      doctorMiniAppKeyboard(webAppUrl, "/"),
    );
    return;
  }

  if (isTodayCommand(message.text)) {
    const doctor = await resolveDoctor(params.prisma, telegramUserId);
    if (!doctor) {
      await send(chatId, UNLINKED_START);
      return;
    }
    const { from, to } = tashkentDayBounds();
    const lines = await withClinic(params.prisma, doctor.clinic_id, async (tx) => {
      const rows = await tx.appointment.findMany({
        where: {
          clinicId: doctor.clinic_id,
          startsAt: { gte: from, lte: to },
          status: { not: "cancelled" },
        },
        include: { patient: { select: { fullName: true } } },
        orderBy: { startsAt: "asc" },
      });
      if (rows.length === 0) return ["Bugun qabul yo'q."];
      return [
        "Bugungi qabullar (Toshkent, UTC+5):",
        ...rows.map((row) => `${formatHm(row.startsAt)} — ${row.patient.fullName}`),
      ];
    });
    await send(chatId, lines.join("\n"), doctorMiniAppKeyboard(webAppUrl, "/"));
  }
}

async function handleLinkStart(params: {
  prisma: PrismaClient;
  token: string | null;
  webAppUrl: string;
  fetchFn?: typeof fetch;
  chatId: string;
  telegramUserId: number;
  rawToken: string;
}): Promise<void> {
  const tokenHash = hashTelegramLinkToken(params.rawToken);
  try {
    const rows = await params.prisma.$queryRaw<ConsumeRow[]>`
      SELECT * FROM consume_tg_link_token(
        ${tokenHash},
        ${BigInt(params.telegramUserId)},
        ${BigInt(params.chatId)}
      )
    `;
    const consumed = rows[0];
    if (!consumed) {
      await sendDoctorTelegramMessage({
        token: params.token,
        chatId: params.chatId,
        text: "Havola yaroqsiz yoki muddati o'tgan. Sozlamalardan yangi ulash havolasini oling.",
        fetchFn: params.fetchFn,
      });
      return;
    }
    await setDoctorChatMenuButton({
      token: params.token,
      chatId: params.chatId,
      webAppUrl: `${params.webAppUrl}/`,
      fetchFn: params.fetchFn,
    });
    await sendDoctorTelegramMessage({
      token: params.token,
      chatId: params.chatId,
      text: `${consumed.clinic_name} uchun Shifokor boti ulandi. Mini-ilovani ochishingiz mumkin.`,
      replyMarkup: doctorMiniAppKeyboard(params.webAppUrl, "/"),
      fetchFn: params.fetchFn,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    console.error("[doctor-bot] link start failed:", message);
    const taken = message.includes("telegram_user_already_linked");
    await sendDoctorTelegramMessage({
      token: params.token,
      chatId: params.chatId,
      text: taken
        ? "Bu Telegram akkaunt boshqa shifokorga ulangan. Avval eski ulanishni uzing."
        : "Ulash amalga oshmadi. Keyinroq qayta urinib ko'ring.",
      fetchFn: params.fetchFn,
    });
  }
}

async function handleCallback(params: {
  prisma: PrismaClient;
  token: string | null;
  webAppUrl: string;
  fetchFn?: typeof fetch;
  callback: NonNullable<ReturnType<typeof parseDoctorBotUpdate>>["callback_query"];
}): Promise<void> {
  const callback = params.callback;
  if (!callback) return;
  const doctor = await resolveDoctor(params.prisma, callback.from.id);
  const parsed = parseDoctorBotCallback(callback.data);
  if (!doctor || !parsed) {
    await answerDoctorCallbackQuery({
      token: params.token,
      callbackQueryId: callback.id,
      text: "Amal bajarilmadi",
      fetchFn: params.fetchFn,
    });
    return;
  }

  let resultText = "Bajarildi";
  if (parsed.kind === "appointment") {
    const updated = await withClinic(params.prisma, doctor.clinic_id, async (tx) => {
      const existing = await tx.appointment.findFirst({
        where: { id: parsed.appointmentId, clinicId: doctor.clinic_id },
      });
      if (!existing) return null;
      return tx.appointment.update({
        where: { id: existing.id },
        data: { status: parsed.action === "came" ? "completed" : "no_show" },
      });
    });
    resultText = updated
      ? parsed.action === "came"
        ? "Keldi deb belgilandi"
        : "Kelmadi deb belgilandi"
      : "Qabul topilmadi";
  } else {
    const updated = await withClinic(params.prisma, doctor.clinic_id, async (tx) => {
      const existing = await tx.conversation.findFirst({
        where: { id: parsed.conversationId, clinicId: doctor.clinic_id },
      });
      if (!existing) return null;
      return tx.conversation.update({
        where: { id: existing.id },
        data:
          parsed.action === "pause"
            ? { status: "handed_off", handoffReason: existing.handoffReason ?? "AI pauza", handoffAt: new Date() }
            : { status: "ai_active", handoffReason: null, handoffAt: null },
      });
    });
    resultText = updated
      ? parsed.action === "pause"
        ? "AI pauza qilindi"
        : "AI yoqildi"
      : "Chat topilmadi";
  }

  await answerDoctorCallbackQuery({
    token: params.token,
    callbackQueryId: callback.id,
    text: resultText,
    fetchFn: params.fetchFn,
  });

  if (callback.message) {
    await editDoctorTelegramMessage({
      token: params.token,
      chatId: String(callback.message.chat.id),
      messageId: callback.message.message_id,
      text: `${callback.message.text ?? "ShifoAI"}\n\n${resultText}`,
      replyMarkup: doctorMiniAppKeyboard(params.webAppUrl, parsed.kind === "appointment" ? "/" : "/chats"),
      fetchFn: params.fetchFn,
    });
  }
}
