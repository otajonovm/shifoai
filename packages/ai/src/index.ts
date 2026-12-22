export {
  estimateCostUsd,
  GEMINI_FLASH_PRICING,
} from "./cost.js";
export {
  formatDoctorAlert,
  type DoctorAlertEvent,
} from "./doctor-alert.js";
export {
  doctorBotTokenFromEnv,
  sendDoctorTelegramMessage,
  type DoctorTelegramSendResult,
} from "./doctor-telegram.js";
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
  buildMaskedHistoryContents,
  type HistoryMessage,
  type MaskedHistory,
} from "./history.js";
export {
  MAX_TOOL_ROUNDS,
  runToolCallingLoop,
  sanitizePatientReply,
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
