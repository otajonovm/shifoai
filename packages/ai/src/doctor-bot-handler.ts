import { isFeatureEnabled, withClinic, type PrismaClient } from "@shifoai/db";
import {
  AUTH_NOT_CONNECTED_MESSAGE,
  FEATURE_DISABLED_MESSAGE,
  featureTariffDefault,
  type ClinicPlan,
  type DoctorCommandParse,
} from "@shifoai/schemas";
import {
  doctorVoiceAttachment,
  DOCTOR_VOICE_MAX_BYTES,
  DOCTOR_VOICE_MAX_SECONDS,
  hashTelegramLinkToken,
  isSlashCommand,
  isTodayCommand,
  parseDoctorBotCallback,
  parseDoctorBotUpdate,
  startPayload,
} from "./doctor-bot.js";
import { detectDoctorLanguage, doctorCopy, UNLINKED_DOCTOR_PROMPT } from "./doctor-command-copy.js";
import {
  applyDoctorPendingPayload,
  executeDoctorCommand,
} from "./doctor-command-exec.js";
import {
  geminiApiKeyFromEnv,
  parseDoctorCommandWithGemini,
  type DoctorCommandParser,
} from "./doctor-command-parse.js";
import {
  MemoryDoctorPendingStore,
  PrismaDoctorPendingStore,
  type DoctorPendingStore,
} from "./doctor-pending.js";
import { tashkentDayBounds, tashkentHm, tashkentYmd } from "./doctor-slots.js";
import {
  answerDoctorCallbackQuery,
  doctorBotTokenFromEnv,
  doctorConfirmKeyboard,
  doctorMiniAppKeyboard,
  downloadDoctorTelegramFile,
  editDoctorTelegramMessage,
  getDoctorTelegramFile,
  sendDoctorChatAction,
  sendDoctorTelegramMessage,
  setDoctorChatMenuButton,
  webAppUrlFromEnv,
  type TelegramReplyMarkup,
} from "./doctor-telegram.js";

type ConsumeRow = { clinic_id: string; user_id: string; clinic_name: string };
type ResolveRow = {
  user_id: string;
  clinic_id: string;
  role: string;
  telegram_chat_id: bigint | null;
};

type DoctorContext = {
  transcript: string;
  intent: string;
  args: Record<string, unknown>;
  expiresAt: number;
};
const doctorContexts = new Map<string, DoctorContext>();

function contextKey(clinicId: string, telegramUserId: number): string {
  return `${clinicId}:${telegramUserId}`;
}

const fallbackPendingStore = new MemoryDoctorPendingStore();

async function resolveDoctor(prisma: PrismaClient, telegramUserId: number): Promise<ResolveRow | null> {
  const rows = await prisma.$queryRaw<ResolveRow[]>`
    SELECT * FROM resolve_doctor_by_tg_id(${BigInt(telegramUserId)})
  `;
  return rows[0] ?? null;
}

function pendingStoreFor(prisma: PrismaClient, override?: DoctorPendingStore): DoctorPendingStore {
  if (override) return override;
  if (typeof (prisma as { doctorBotPendingAction?: unknown }).doctorBotPendingAction === "object") {
    return new PrismaDoctorPendingStore(prisma);
  }
  return fallbackPendingStore;
}

export async function handleDoctorBotUpdate(params: {
  prisma: PrismaClient;
  update: unknown;
  token?: string | null;
  webAppUrl?: string;
  fetchFn?: typeof fetch;
  parseCommand?: DoctorCommandParser;
  pendingStore?: DoctorPendingStore;
  now?: Date;
}): Promise<void> {
  const update = parseDoctorBotUpdate(params.update);
  if (!update) return;

  const token = params.token ?? doctorBotTokenFromEnv();
  const webAppUrl = params.webAppUrl ?? webAppUrlFromEnv();
  const fetchFn = params.fetchFn;
  const send = (chatId: string, text: string, replyMarkup?: TelegramReplyMarkup) =>
    sendDoctorTelegramMessage({ token, chatId, text, replyMarkup, fetchFn });

  if (update.callback_query) {
    await handleCallback({
      prisma: params.prisma,
      token,
      webAppUrl,
      fetchFn,
      callback: update.callback_query,
      pendingStore: pendingStoreFor(params.prisma, params.pendingStore),
    });
    return;
  }

  const message = update.message;
  if (!message?.from || !message.chat) return;
  const chatId = String(message.chat.id);
  const telegramUserId = message.from.id;
  const payload = startPayload(message.text);

  if (payload !== null) {
    if (payload.startsWith("login_")) {
      await handleWebLoginStart({
        prisma: params.prisma,
        token,
        fetchFn,
        chatId,
        telegramUserId,
        rawToken: payload.slice("login_".length),
      });
      return;
    }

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
      await send(chatId, UNLINKED_DOCTOR_PROMPT);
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
      await send(chatId, UNLINKED_DOCTOR_PROMPT);
      return;
    }
    const todayCommandsOn = await isFeatureEnabled(
      params.prisma,
      doctor.clinic_id,
      "doctor_voice_commands",
      (plan) => featureTariffDefault("doctor_voice_commands", plan as ClinicPlan),
    );
    if (!todayCommandsOn) {
      await send(chatId, FEATURE_DISABLED_MESSAGE);
      return;
    }
    const { from, to } = tashkentDayBounds(tashkentYmd(params.now));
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
        ...rows.map((row) => `${tashkentHm(row.startsAt)} — ${row.patient.fullName}`),
      ];
    });
    await send(chatId, lines.join("\n"), doctorMiniAppKeyboard(webAppUrl, "/"));
    return;
  }

  const voice = doctorVoiceAttachment(message);
  const plainText = message.text?.trim() ?? "";
  if (!voice && (!plainText || isSlashCommand(plainText))) return;

  const language = detectDoctorLanguage(plainText);
  const copy = doctorCopy(language);
  const doctor = await resolveDoctor(params.prisma, telegramUserId);
  if (!doctor) {
    await send(chatId, UNLINKED_DOCTOR_PROMPT);
    return;
  }
  const commandsOn = await isFeatureEnabled(
    params.prisma,
    doctor.clinic_id,
    "doctor_voice_commands",
    (plan) => featureTariffDefault("doctor_voice_commands", plan as ClinicPlan),
  );
  if (!commandsOn) {
    await send(chatId, FEATURE_DISABLED_MESSAGE);
    return;
  }

  if (voice) {
    await sendDoctorChatAction({ token, chatId, action: "typing", fetchFn });
    if ((voice.fileSize ?? 0) > DOCTOR_VOICE_MAX_BYTES) {
      await send(chatId, copy.tooLarge);
      return;
    }
    if ((voice.duration ?? 0) > DOCTOR_VOICE_MAX_SECONDS) {
      await send(chatId, copy.tooLong);
      return;
    }
  }

  try {
    const key = contextKey(doctor.clinic_id, telegramUserId);
    const storedContext = doctorContexts.get(key);
    const context =
      storedContext && storedContext.expiresAt > Date.now()
        ? {
            transcript: storedContext.transcript,
            intent: storedContext.intent,
            args: storedContext.args,
          }
        : undefined;
    if (storedContext && storedContext.expiresAt <= Date.now()) {
      doctorContexts.delete(key);
    }
    const clinic = await withClinic(params.prisma, doctor.clinic_id, async (tx) => {
      const [row, services] = await Promise.all([
        tx.clinic.findFirst({ where: { id: doctor.clinic_id } }),
        tx.service.findMany({
          where: { clinicId: doctor.clinic_id, isActive: true },
          orderBy: { sortOrder: "asc" },
          select: { id: true, name: true, durationMinutes: true },
        }),
      ]);
      return { name: row?.name ?? "ShifoAI", services };
    });

    let audio: { bytes: Uint8Array; mimeType: string } | undefined;
    if (voice) {
      const file = await getDoctorTelegramFile({ token, fileId: voice.fileId, fetchFn });
      if (!file) {
        await send(chatId, copy.downloadFailed);
        return;
      }
      if ((file.fileSize ?? 0) > DOCTOR_VOICE_MAX_BYTES) {
        await send(chatId, copy.tooLarge);
        return;
      }
      const bytes = await downloadDoctorTelegramFile({ token, filePath: file.filePath, fetchFn });
      if (!bytes) {
        await send(chatId, copy.downloadFailed);
        return;
      }
      if (bytes.byteLength > DOCTOR_VOICE_MAX_BYTES) {
        await send(chatId, copy.tooLarge);
        return;
      }
      audio = { bytes, mimeType: voice.mimeType };
    }

    const parser = params.parseCommand ?? parseDoctorCommandWithGemini;
    if (!params.parseCommand && !geminiApiKeyFromEnv()) {
      await send(chatId, copy.geminiMissing);
      return;
    }

    let parsed: DoctorCommandParse;
    try {
      parsed = await parser({
        text: plainText || undefined,
        audio,
        clinic: { clinicName: clinic.name, now: params.now, services: clinic.services, context },
        fetchFn,
      });
    } catch (error) {
      const messageText = error instanceof Error ? error.message : "";
      console.error("[doctor-bot] command parse failed:", messageText.slice(0, 180));
      await send(chatId, copy.parseFailed);
      return;
    }

    doctorContexts.set(contextKey(doctor.clinic_id, telegramUserId), {
      transcript: parsed.transcript,
      intent: parsed.intent,
      args: parsed.args as unknown as Record<string, unknown>,
      expiresAt: Date.now() + 10 * 60_000,
    });

    const result = await executeDoctorCommand({
      prisma: params.prisma,
      clinicId: doctor.clinic_id,
      parsed,
      voice: Boolean(voice),
      now: params.now,
    });

    const updateId =
      typeof params.update === "object" &&
      params.update !== null &&
      "update_id" in params.update &&
      typeof params.update.update_id === "number"
        ? String(params.update.update_id)
        : null;
    await withClinic(params.prisma, doctor.clinic_id, async (tx) => {
      const history = (tx as unknown as {
        voiceActionHistory?: {
          create(args: { data: Record<string, unknown> }): Promise<unknown>;
        };
      }).voiceActionHistory;
      await history?.create({
        data: {
          clinicId: doctor.clinic_id,
          userId: doctor.user_id,
          telegramUserId,
          messageId: updateId,
          intent: parsed.intent,
          actionSummary: parsed.intent,
          confirmationStatus: result.kind === "confirm" ? "pending" : "not_required",
          executionStatus: result.kind === "confirm" ? "queued" : "executed",
          executedAt: result.kind === "confirm" ? null : new Date(),
        },
      }).catch(() => undefined);
    });

    if (result.kind === "confirm" && result.payload) {
      const store = pendingStoreFor(params.prisma, params.pendingStore);
      const pending = await store.create({
        clinicId: doctor.clinic_id,
        userId: doctor.user_id,
        telegramUserId,
        telegramChatId: chatId,
        payload: result.payload,
        now: params.now,
      });
      await send(
        chatId,
        `${result.text}\n\n${result.payload.language === "ru" ? "Подтвердите действие." : "Amalni tasdiqlang."}`,
        doctorConfirmKeyboard(pending.id, result.payload.language),
      );
      return;
    }

    await send(chatId, result.text);
  } catch (error) {
    const messageText = error instanceof Error ? error.message : "";
    console.error("[doctor-bot] command failed:", messageText.slice(0, 180));
    await send(chatId, copy.parseFailed);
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
  pendingStore: DoctorPendingStore;
}): Promise<void> {
  const callback = params.callback;
  if (!callback) return;
  const loginCallback = parseWebLoginCallback(callback.data);
  if (loginCallback) {
    await handleWebLoginCallback({
      prisma: params.prisma,
      token: params.token,
      fetchFn: params.fetchFn,
      callback,
      rawToken: loginCallback.rawToken,
      action: loginCallback.action,
    });
    return;
  }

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

  if (parsed.kind === "pending") {
    await handlePendingCallback({
      ...params,
      doctor,
      pendingId: parsed.pendingId,
      action: parsed.action,
      callback,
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

async function handlePendingCallback(params: {
  prisma: PrismaClient;
  token: string | null;
  fetchFn?: typeof fetch;
  pendingStore: DoctorPendingStore;
  doctor: ResolveRow;
  pendingId: string;
  action: "confirm" | "cancel";
  callback: NonNullable<ReturnType<typeof parseDoctorBotUpdate>>["callback_query"];
}): Promise<void> {
  const callback = params.callback;
  if (!callback) return;
  const existing = await params.pendingStore.get(params.doctor.clinic_id, params.pendingId);
  const language = existing?.payload.language ?? "uz";
  const copy = doctorCopy(language);

  const finish = async (text: string) => {
    await answerDoctorCallbackQuery({
      token: params.token,
      callbackQueryId: callback.id,
      text,
      fetchFn: params.fetchFn,
    });
    if (callback.message) {
      await editDoctorTelegramMessage({
        token: params.token,
        chatId: String(callback.message.chat.id),
        messageId: callback.message.message_id,
        text: `${callback.message.text ?? "ShifoAI"}\n\n${text}`,
        fetchFn: params.fetchFn,
      });
    } else {
      await sendDoctorTelegramMessage({
        token: params.token,
        chatId: String(params.doctor.telegram_chat_id ?? ""),
        text,
        fetchFn: params.fetchFn,
      });
    }
  };

  if (!existing) {
    await finish(copy.alreadyUsed);
    return;
  }
  if (existing.telegramUserId !== callback.from.id || existing.clinicId !== params.doctor.clinic_id) {
    await answerDoctorCallbackQuery({
      token: params.token,
      callbackQueryId: callback.id,
      text: copy.wrongUser,
      fetchFn: params.fetchFn,
    });
    return;
  }
  if (existing.consumedAt) {
    await finish(copy.alreadyUsed);
    return;
  }
  if (existing.expiresAt.getTime() <= Date.now()) {
    await params.pendingStore.consume(params.doctor.clinic_id, params.pendingId);
    await finish(copy.expired);
    return;
  }

  const consumed = await params.pendingStore.consume(params.doctor.clinic_id, params.pendingId);
  if (!consumed) {
    await finish(copy.alreadyUsed);
    return;
  }

  if (params.action === "cancel") {
    await params.pendingStore.complete(params.doctor.clinic_id, params.pendingId, "cancelled");
    await withClinic(params.prisma, params.doctor.clinic_id, async (tx) => {
      const history = (tx as unknown as {
        voiceActionHistory?: {
          create(args: { data: Record<string, unknown> }): Promise<unknown>;
        };
      }).voiceActionHistory;
      await history?.create({
        data: {
          clinicId: params.doctor.clinic_id,
          userId: params.doctor.user_id,
          telegramUserId: existing.telegramUserId,
          intent: consumed.payload.intent,
          actionSummary: consumed.payload.intent,
          confirmationStatus: "cancelled",
          executionStatus: "cancelled",
          executedAt: new Date(),
        },
      }).catch(() => undefined);
    });
    await finish(copy.cancelled);
    return;
  }

  let resultText: string;
  let executed = false;
  try {
    const result = await applyDoctorPendingPayload({
      prisma: params.prisma,
      clinicId: params.doctor.clinic_id,
      userId: params.doctor.user_id,
      payload: consumed.payload,
    });
    resultText = result.text;
    executed = result.ok;
    await params.pendingStore.complete(
      params.doctor.clinic_id,
      params.pendingId,
      result.ok ? "succeeded" : "failed",
      result.ok ? undefined : "action_not_applied",
    );
  } catch (error) {
    await params.pendingStore.complete(
      params.doctor.clinic_id,
      params.pendingId,
      "failed",
      error instanceof Error ? "backend_execution_failed" : "unknown_execution_error",
    );
    resultText =
      consumed.payload.language === "ru"
        ? "Действие не выполнено из-за внутренней ошибки."
        : "Amal ichki xato tufayli bajarilmadi.";
  }
  await withClinic(params.prisma, params.doctor.clinic_id, async (tx) => {
    const history = (tx as unknown as {
      voiceActionHistory?: {
        create(args: { data: Record<string, unknown> }): Promise<unknown>;
      };
    }).voiceActionHistory;
    await history?.create({
      data: {
        clinicId: params.doctor.clinic_id,
        userId: params.doctor.user_id,
        telegramUserId: existing.telegramUserId,
        intent: consumed.payload.intent,
        actionSummary: consumed.payload.intent,
        confirmationStatus: "confirmed",
        executionStatus: executed ? "executed" : "failed",
        executedAt: new Date(),
      },
    }).catch(() => undefined);
  });
  await finish(resultText);
}

const WEB_LOGIN_CALLBACK_RE = /^v1:wlogin:([A-Za-z0-9_-]{16,48}):(ok|no)$/;

function parseWebLoginCallback(
  data: string | undefined | null,
): { rawToken: string; action: "ok" | "no" } | null {
  if (!data) return null;
  const match = WEB_LOGIN_CALLBACK_RE.exec(data);
  if (!match?.[1] || (match[2] !== "ok" && match[2] !== "no")) return null;
  return { rawToken: match[1], action: match[2] };
}

async function handleWebLoginStart(params: {
  prisma: PrismaClient;
  token: string | null;
  fetchFn?: typeof fetch;
  chatId: string;
  telegramUserId: number;
  rawToken: string;
}): Promise<void> {
  const send = (text: string, replyMarkup?: TelegramReplyMarkup) =>
    sendDoctorTelegramMessage({
      token: params.token,
      chatId: params.chatId,
      text,
      replyMarkup,
      fetchFn: params.fetchFn,
    });
  if (!/^[A-Za-z0-9_-]{16,48}$/.test(params.rawToken)) {
    await send("Kirish havolasi yaroqsiz. Veb-paneldan qayta urinib ko‘ring.");
    return;
  }
  const doctor = await resolveDoctor(params.prisma, params.telegramUserId);
  if (!doctor) {
    await params.prisma.$queryRaw`
      SELECT * FROM confirm_telegram_web_login(${hashTelegramLinkToken(params.rawToken)}, ${BigInt(params.telegramUserId)})
    `;
    await send(AUTH_NOT_CONNECTED_MESSAGE);
    return;
  }
  await send("ShifoAI veb-paneliga kirishni tasdiqlaysizmi?", {
    inline_keyboard: [
      [{ text: "Kirishni tasdiqlash", callback_data: `v1:wlogin:${params.rawToken}:ok` }],
      [{ text: "Bekor qilish", callback_data: `v1:wlogin:${params.rawToken}:no` }],
    ],
  });
}

async function handleWebLoginCallback(params: {
  prisma: PrismaClient;
  token: string | null;
  fetchFn?: typeof fetch;
  callback: NonNullable<ReturnType<typeof parseDoctorBotUpdate>>["callback_query"];
  rawToken: string;
  action: "ok" | "no";
}): Promise<void> {
  const callback = params.callback;
  if (!callback) return;
  if (params.action === "no") {
    await answerDoctorCallbackQuery({
      token: params.token,
      callbackQueryId: callback.id,
      text: "Bekor qilindi",
      fetchFn: params.fetchFn,
    });
    return;
  }
  const rows = await params.prisma.$queryRaw<Array<{ status: string }>>`
    SELECT * FROM confirm_telegram_web_login(${hashTelegramLinkToken(params.rawToken)}, ${BigInt(callback.from.id)})
  `;
  const status = rows[0]?.status;
  const text =
    status === "confirmed"
      ? "Tasdiqlandi. Veb-panelga qayting."
      : status === "rejected"
        ? AUTH_NOT_CONNECTED_MESSAGE
        : "Kirish havolasi yaroqsiz yoki muddati o‘tgan.";
  await answerDoctorCallbackQuery({
    token: params.token,
    callbackQueryId: callback.id,
    text,
    fetchFn: params.fetchFn,
  });
  if (callback.message?.chat) {
    await sendDoctorTelegramMessage({
      token: params.token,
      chatId: String(callback.message.chat.id),
      text,
      fetchFn: params.fetchFn,
    });
  }
}
