export {
  estimateCostUsd,
  GEMINI_FLASH_PRICING,
} from "./cost.js";
export {
  formatDoctorAlert,
  type DoctorAlertEvent,
} from "./doctor-alert.js";
export {
  answerDoctorCallbackQuery,
  doctorAlertKeyboard,
  doctorBotTokenFromEnv,
  doctorBotUsernameFromEnv,
  doctorBotWebhookSecretFromEnv,
  doctorConfirmKeyboard,
  doctorMiniAppKeyboard,
  doctorReportsKeyboard,
  downloadDoctorTelegramFile,
  editDoctorTelegramMessage,
  getDoctorTelegramFile,
  miniAppUrl,
  resetDoctorBotUsernameCache,
  resolveDoctorBotUsername,
  sendDoctorChatAction,
  sendDoctorTelegramMessage,
  setDoctorChatMenuButton,
  webAppUrlFromEnv,
  type DoctorTelegramSendResult,
  type TelegramInlineKeyboardButton,
  type TelegramInlineKeyboardMarkup,
  type TelegramReplyMarkup,
} from "./doctor-telegram.js";
export {
  DOCTOR_BOT_UPDATE_DEDUPE_TTL_SECONDS,
  TELEGRAM_LINK_TOKEN_TTL_MS,
  hashTelegramLinkToken,
  doctorVoiceAttachment,
  DOCTOR_VOICE_MAX_BYTES,
  DOCTOR_VOICE_MAX_SECONDS,
  isSlashCommand,
  isTodayCommand,
  parseDoctorBotCallback,
  parseDoctorBotUpdate,
  startPayload,
  verifyDoctorBotWebhookSecret,
  type DoctorBotAudio,
  type DoctorBotCallback,
  type DoctorBotCallbackQuery,
  type DoctorBotMessage,
  type DoctorBotTelegramUser,
  type DoctorBotUpdate,
  type DoctorBotVoice,
} from "./doctor-bot.js";
export { handleDoctorBotUpdate } from "./doctor-bot-handler.js";
export {
  digestClaimKey,
  formatEveningDigest,
  formatMorningDigest,
  shouldSendDigest,
  tashkentHmNow,
  tashkentYmdNow,
  type DigestType,
  type EveningDigestInput,
  type MorningDigestInput,
} from "./doctor-digest.js";
export {
  extractCheckoutAmounts,
  findMoneyMentions,
  formatUzsAmount,
  parseUzsAmount,
} from "./uzs-amount.js";
export {
  detectDoctorLanguage,
  doctorCopy,
  missingFieldsReply,
} from "./doctor-command-copy.js";
export {
  applyDoctorPendingPayload,
  executeDoctorCommand,
} from "./doctor-command-exec.js";
export {
  buildDoctorCommandSystemPrompt,
  geminiApiKeyFromEnv,
  parseDoctorCommandWithGemini,
  type DoctorCommandParser,
} from "./doctor-command-parse.js";
export {
  DOCTOR_PENDING_TTL_MS,
  MemoryDoctorPendingStore,
  PrismaDoctorPendingStore,
  type DoctorPendingStore,
} from "./doctor-pending.js";
export {
  evaluateAiGuard,
  startOfClinicDayUtc,
  type AiGuardBlockReason,
  type AiGuardDecision,
} from "./guardrails.js";
export {
  detectEmergency,
  preferLanguage,
  type EmergencyDetection,
} from "./emergency.js";
export {
  maskPii,
  unmaskPii,
  PatternPiiMasker,
  type PiiMasker,
  type PiiMaskResult,
} from "./mask.js";
export {
  INVALID_BOOKING_PHONE_ERROR,
  normalizeAiBookingPhone,
  stripPhoneFormatting,
  type AiBookingPhoneResult,
} from "./phone.js";
export {
  normalizePatientName,
  patientNamesMatch,
  selectPatientByPhoneAndName,
  type PatientPhoneMatch,
} from "./patient-match.js";
export {
  analyzeDoctorStyle,
  formatStyleProfileForPrompt,
  heuristicAnalyzeStyle,
  maskStyleSamples,
  parseStyleProfile,
  parseStyleProfileJson,
  sanitizeStyleExample,
  STYLE_ANALYSIS_MARKER,
  STYLE_ANALYSIS_SYSTEM_PROMPT,
  STYLE_EXAMPLE_COUNT,
  STYLE_LIVE_REFRESH_MIN_NEW,
  STYLE_SAMPLE_MIN,
  TELEGRAM_EXPORT_MAX_BYTES,
  TELEGRAM_EXPORT_SAMPLE_MAX,
  TELEGRAM_EXPORT_SAMPLE_MIN,
  type StyleAnalysisResult,
  type StyleEmojiUsage,
  type StyleFormality,
  type StyleLanguageMix,
  type StyleLength,
  type StyleProfile,
} from "./style-profile.js";
export {
  parseTelegramExportJson,
  splitPastedStyleSamples,
  type TelegramExportParseOptions,
  type TelegramExportParseResult,
} from "./telegram-export.js";
export {
  buildMaskedHistoryContents,
  type HistoryMessage,
  type MaskedHistory,
} from "./history.js";
export {
  MAX_TOOL_ROUNDS,
  runToolCallingLoop,
  sanitizePatientReply,
  stripChatMarkdown,
  type ToolFunctionResponse,
  type ToolLoopResult,
} from "./conversation-loop.js";
export {
  buildDentalAdminSystemPrompt,
  buildUserTurn,
  DENTAL_ADMIN_SYSTEM_PROMPT,
  fallbackAdminReply,
  formatClinicClock,
  handoffAdminReply,
  type ClinicAdminContext,
  type ClinicAdminStyleContext,
  type ClinicClock,
  type ClinicServiceContext,
  type ClinicWorkingHoursContext,
} from "./prompt.js";
export {
  createAiProviderFromEnv,
  DEFAULT_GEMINI_MODEL,
  GeminiAiProvider,
  MockAiProvider,
  UnconfiguredLlmAdapter,
  UnconfiguredSttAdapter,
  type AiProvider,
  type LlmAdapter,
  type LlmCompletion,
  type LlmCompletionRequest,
  type LlmContentTurn,
  type LlmGeminiPart,
  type LlmMessage,
  type SttAdapter,
  type SttRequest,
  type SttResult,
} from "./provider.js";
export {
  AI_TOOL_NAMES,
  geminiToolDeclarations,
  parseToolCallsFromModelText,
  type AiToolCall,
  type AiToolName,
} from "./tools.js";
