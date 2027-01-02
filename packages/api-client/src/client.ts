import {
  appointmentCheckoutSchema,
  appointmentCreateSchema,
  appointmentListResponseSchema,
  appointmentSchema,
  appointmentSettleDebtSchema,
  appointmentStatusUpdateSchema,
  appointmentUpdateSchema,
  authChangePasswordRequestSchema,
  authChangePasswordResponseSchema,
  authLoginRequestSchema,
  authLogoutResponseSchema,
  authMeResponseSchema,
  authMethodsResponseSchema,
  authProvidersResponseSchema,
  authSessionSchema,
  authUnlinkResponseSchema,
  availableSlotsResponseSchema,
  aiStyleAnalyzeTextSchema,
  aiStyleImportTelegramSchema,
  aiStylePatchSchema,
  aiStyleSettingsSchema,
  aiUsageSummarySchema,
  clinicSettingsSchema,
  clinicSettingsUpdateSchema,
  conversationDetailSchema,
  conversationListResponseSchema,
  conversationSchema,
  healthResponseSchema,
  messageItemSchema,
  notificationSettingsSchema,
  notificationSettingsUpdateSchema,
  notificationTestResponseSchema,
  sendDoctorReplySchema,
  simulateInboundMessageSchema,
  toggleHandoffSchema,
  patientCreateSchema,
  patientDetailSchema,
  patientListResponseSchema,
  patientMergeSchema,
  patientNoteCreateSchema,
  patientNoteSchema,
  patientSchema,
  patientUpdateSchema,
  serviceCreateSchema,
  serviceSchema,
  serviceUpdateSchema,
  todayDashboardResponseSchema,
  workingHoursListSchema,
  workingHoursUpdateSchema,
  instagramConnectionSchema,
  instagramConnectionTestSchema,
  instagramConnectUrlSchema,
  instagramToggleSchema,
  telegramConnectTokenResponseSchema,
  telegramConnectionSchema,
  telegramConnectionTestSchema,
  telegramLinkRequestSchema,
  telegramWebAppAuthRequestSchema,
  telegramWebAppAuthResponseSchema,
  googleLinkStartResponseSchema,
  oauthExchangeRequestSchema,
  telegramLoginWidgetRequestSchema,
  telegramWebLoginStartResponseSchema,
  telegramWebLoginStatusResponseSchema,
  doctorBotStatusSchema,
  doctorBotLinkTokenResponseSchema,
  doctorBotUnlinkResponseSchema,
  recallStatsSchema,
  recallTaskListSchema,
  recallRuleListSchema,
  recallTaskSchema,
  recallTaskCreateSchema,
  recallRuleSchema,
  recallRuleUpdateSchema,
  recallTaskActionSchema,
  recallPreviewSchema,
  recallGenerateSchema,
  recallDeliverySchema,
  recallPreferencesSchema,
  recallPreferenceListSchema,
  waitlistEntryListSchema,
  waitlistEntrySchema,
  waitlistCreateSchema,
  slotOfferListSchema,
  slotOfferSchema,
  slotOfferCreateSchema,
  smartCalendarStatsSchema,
  type AiStyleAnalyzeText,
  type AiStyleImportTelegram,
  type AiStylePatch,
  type AiStyleSettings,
  type AiUsageSummary,
  type Appointment,
  type AppointmentCheckout,
  type AppointmentCreate,
  type AppointmentListQuery,
  type AppointmentListResponse,
  type AppointmentSettleDebt,
  type AppointmentStatusUpdate,
  type AppointmentUpdate,
  type AuthChangePasswordRequest,
  type AuthChangePasswordResponse,
  type AuthLoginRequest,
  type AuthLogoutResponse,
  type AuthMeResponse,
  type AuthMethodsResponse,
  type AuthProvidersResponse,
  type AuthSession,
  type AuthUnlinkResponse,
  type AvailableSlotsQuery,
  type AvailableSlotsResponse,
  type ClinicSettings,
  type ClinicSettingsUpdate,
  type Conversation,
  type ConversationDetail,
  type ConversationListFilter,
  type ConversationListResponse,
  type HealthResponse,
  type MessageItem,
  type NotificationSettings,
  type NotificationSettingsUpdate,
  type NotificationTestResponse,
  type SendDoctorReply,
  type SimulateInboundMessage,
  type ToggleHandoff,
  type Patient,
  type PatientCreate,
  type PatientDetail,
  type PatientListQuery,
  type PatientListResponse,
  type PatientMerge,
  type PatientNote,
  type PatientNoteCreate,
  type PatientUpdate,
  type Service,
  type ServiceCreate,
  type ServiceUpdate,
  type TodayDashboardResponse,
  type WorkingHoursList,
  type WorkingHoursUpdate,
  type InstagramConnection,
  type InstagramConnectionTest,
  type InstagramConnectUrl,
  type InstagramToggle,
  type TelegramConnectTokenResponse,
  type TelegramConnection,
  type TelegramConnectionTest,
  type TelegramLinkRequest,
  type TelegramWebAppAuthRequest,
  type TelegramWebAppAuthResponse,
  type GoogleLinkStartResponse,
  type OauthExchangeRequest,
  type TelegramLoginWidgetRequest,
  type TelegramWebLoginStartResponse,
  type TelegramWebLoginStatusResponse,
  type DoctorBotStatus,
  type DoctorBotLinkTokenResponse,
  type DoctorBotUnlinkResponse,
  reportsSummarySchema,
  type ReportsSummary,
  type ReportsSummaryQuery,
  adminClinicDetailSchema,
  adminFeatureResetSchema,
  adminFeatureUpdateSchema,
  clinicFeaturesResponseSchema,
  adminClinicListResponseSchema,
  adminClinicUpdateRequestSchema,
  adminCreateClinicRequestSchema,
  adminCreateClinicResponseSchema,
  adminEnrollStartRequestSchema,
  adminEnrollStartResponseSchema,
  adminMeResponseSchema,
  adminPasswordLoginRequestSchema,
  adminPasswordLoginResponseSchema,
  adminRetryJobRequestSchema,
  adminSessionSchema,
  adminSupportRequestSchema,
  adminSupportResponseSchema,
  adminSystemStatusSchema,
  adminTotpRequestSchema,
  type AdminClinicDetail,
  type AdminFeatureReset,
  type AdminFeatureUpdate,
  type ClinicFeaturesResponse,
  type AdminClinicListQuery,
  type AdminClinicListResponse,
  type AdminClinicUpdateRequest,
  type AdminCreateClinicRequest,
  type AdminCreateClinicResponse,
  type AdminEnrollStartRequest,
  type AdminEnrollStartResponse,
  type AdminMeResponse,
  type AdminPasswordLoginRequest,
  type AdminPasswordLoginResponse,
  type AdminRetryJobRequest,
  type AdminSession,
  type AdminSupportRequest,
  type AdminSupportResponse,
  type AdminSystemStatus,
  type AdminTotpRequest,
  type RecallTask,
  type RecallTaskCreate,
  type RecallTaskAction,
  type RecallRule,
  type RecallRuleUpdate,
  type RecallPreferences,
  type WaitlistCreate,
  type WaitlistEntry,
  type SlotOfferCreate,
  type SlotOffer,
} from "@shifoai/schemas";

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export interface FetchLike {
  (input: string, init?: RequestInit): Promise<FetchResponseLike>;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message = `Request failed with status ${status}`,
    readonly body: unknown = undefined,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class ApiClient {
  readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly fetchFn: FetchLike = globalThis.fetch as FetchLike,
    private readonly accessToken?: string | null,
    private readonly credentials: "include" | "omit" | "same-origin" = "include",
  ) {
    this.baseUrl =
      baseUrl === "" ? "" : new URL(baseUrl).toString().replace(/\/$/, "");
  }

  withAccessToken(accessToken: string | null): ApiClient {
    return new ApiClient(this.baseUrl, this.fetchFn, accessToken, this.credentials);
  }

  async getHealth(): Promise<HealthResponse> {
    return this.request("GET", "/health", healthResponseSchema);
  }

  async login(body: AuthLoginRequest): Promise<AuthSession> {
    const payload = authLoginRequestSchema.parse(body);
    return this.request("POST", "/api/v1/auth/login", authSessionSchema, payload);
  }

  async refresh(): Promise<AuthSession> {
    return this.request("POST", "/api/v1/auth/refresh", authSessionSchema);
  }

  async logout(): Promise<AuthLogoutResponse> {
    return this.request("POST", "/api/v1/auth/logout", authLogoutResponseSchema);
  }

  async me(): Promise<AuthMeResponse> {
    return this.request("GET", "/api/v1/auth/me", authMeResponseSchema);
  }

  async changePassword(body: AuthChangePasswordRequest): Promise<AuthChangePasswordResponse> {
    const payload = authChangePasswordRequestSchema.parse(body);
    return this.request(
      "POST",
      "/api/v1/auth/change-password",
      authChangePasswordResponseSchema,
      payload,
    );
  }

  async adminLogin(body: AdminPasswordLoginRequest): Promise<AdminPasswordLoginResponse> {
    return this.request(
      "POST",
      "/api/v1/admin/auth/login",
      adminPasswordLoginResponseSchema,
      adminPasswordLoginRequestSchema.parse(body),
    );
  }

  async adminTotp(body: AdminTotpRequest): Promise<AdminSession> {
    return this.request(
      "POST",
      "/api/v1/admin/auth/totp",
      adminSessionSchema,
      adminTotpRequestSchema.parse(body),
    );
  }

  async adminEnrollStart(body: AdminEnrollStartRequest): Promise<AdminEnrollStartResponse> {
    return this.request(
      "POST",
      "/api/v1/admin/auth/enroll/start",
      adminEnrollStartResponseSchema,
      adminEnrollStartRequestSchema.parse(body),
    );
  }

  async adminEnrollConfirm(body: AdminTotpRequest): Promise<AdminSession> {
    return this.request(
      "POST",
      "/api/v1/admin/auth/enroll/confirm",
      adminSessionSchema,
      adminTotpRequestSchema.parse(body),
    );
  }

  async adminRefresh(): Promise<AdminSession> {
    return this.request("POST", "/api/v1/admin/auth/refresh", adminSessionSchema);
  }

  async adminLogout(): Promise<{ ok: true }> {
    return this.request("POST", "/api/v1/admin/auth/logout", authLogoutResponseSchema);
  }

  async adminMe(): Promise<AdminMeResponse> {
    return this.request("GET", "/api/v1/admin/auth/me", adminMeResponseSchema);
  }

  async adminListClinics(query: AdminClinicListQuery = {}): Promise<AdminClinicListResponse> {
    const params = new URLSearchParams();
    if (query.q) params.set("q", query.q);
    if (query.filter) params.set("filter", query.filter);
    if (query.page) params.set("page", String(query.page));
    if (query.pageSize) params.set("pageSize", String(query.pageSize));
    const suffix = params.toString() ? `?${params}` : "";
    return this.request("GET", `/api/v1/admin/clinics${suffix}`, adminClinicListResponseSchema);
  }

  async adminCreateClinic(body: AdminCreateClinicRequest): Promise<AdminCreateClinicResponse> {
    return this.request(
      "POST",
      "/api/v1/admin/clinics",
      adminCreateClinicResponseSchema,
      adminCreateClinicRequestSchema.parse(body),
    );
  }

  async adminGetClinic(id: string): Promise<AdminClinicDetail> {
    return this.request(
      "GET",
      `/api/v1/admin/clinics/${encodeURIComponent(id)}`,
      adminClinicDetailSchema,
    );
  }

  async adminSetClinicFeature(id: string, body: AdminFeatureUpdate): Promise<AdminClinicDetail> {
    return this.request(
      "POST",
      `/api/v1/admin/clinics/${encodeURIComponent(id)}/features`,
      adminClinicDetailSchema,
      adminFeatureUpdateSchema.parse(body),
    );
  }

  async adminResetClinicFeature(id: string, body: AdminFeatureReset): Promise<AdminClinicDetail> {
    return this.request(
      "POST",
      `/api/v1/admin/clinics/${encodeURIComponent(id)}/features/reset`,
      adminClinicDetailSchema,
      adminFeatureResetSchema.parse(body),
    );
  }

  async adminUpdateClinic(id: string, body: AdminClinicUpdateRequest): Promise<AdminClinicDetail> {
    return this.request(
      "PATCH",
      `/api/v1/admin/clinics/${encodeURIComponent(id)}`,
      adminClinicDetailSchema,
      adminClinicUpdateRequestSchema.parse(body),
    );
  }

  async adminSupport(id: string, body: AdminSupportRequest): Promise<AdminSupportResponse> {
    return this.request(
      "POST",
      `/api/v1/admin/clinics/${encodeURIComponent(id)}/support`,
      adminSupportResponseSchema,
      adminSupportRequestSchema.parse(body),
    );
  }

  async adminSystemStatus(): Promise<AdminSystemStatus> {
    return this.request("GET", "/api/v1/admin/system", adminSystemStatusSchema);
  }

  async adminRetryJob(body: AdminRetryJobRequest): Promise<{ ok: true }> {
    return this.request(
      "POST",
      "/api/v1/admin/system/retry",
      authLogoutResponseSchema,
      adminRetryJobRequestSchema.parse(body),
    );
  }

  async telegramWebApp(body: TelegramWebAppAuthRequest): Promise<TelegramWebAppAuthResponse> {
    const payload = telegramWebAppAuthRequestSchema.parse(body);
    return this.request(
      "POST",
      "/api/v1/auth/telegram-webapp",
      telegramWebAppAuthResponseSchema,
      payload,
    );
  }

  async getAuthProviders(): Promise<AuthProvidersResponse> {
    return this.request("GET", "/api/v1/auth/providers", authProvidersResponseSchema);
  }

  async exchangeOauth(body: OauthExchangeRequest): Promise<AuthSession> {
    return this.request(
      "POST",
      "/api/v1/auth/oauth/exchange",
      authSessionSchema,
      oauthExchangeRequestSchema.parse(body),
    );
  }

  async telegramLogin(body: TelegramLoginWidgetRequest): Promise<AuthSession> {
    return this.request(
      "POST",
      "/api/v1/auth/telegram-login",
      authSessionSchema,
      telegramLoginWidgetRequestSchema.parse(body),
    );
  }

  async startTelegramWebLogin(): Promise<TelegramWebLoginStartResponse> {
    return this.request(
      "POST",
      "/api/v1/auth/telegram-login/start",
      telegramWebLoginStartResponseSchema,
    );
  }

  async telegramWebLoginStatus(token: string): Promise<TelegramWebLoginStatusResponse> {
    return this.request(
      "GET",
      `/api/v1/auth/telegram-login/status?token=${encodeURIComponent(token)}`,
      telegramWebLoginStatusResponseSchema,
    );
  }

  async getAuthMethods(): Promise<AuthMethodsResponse> {
    return this.request("GET", "/api/v1/auth/methods", authMethodsResponseSchema);
  }

  async startGoogleLink(): Promise<GoogleLinkStartResponse> {
    return this.request("POST", "/api/v1/auth/google/link", googleLinkStartResponseSchema);
  }

  async unlinkGoogle(): Promise<AuthUnlinkResponse> {
    return this.request("DELETE", "/api/v1/auth/google", authUnlinkResponseSchema);
  }

  async unlinkTelegramLogin(): Promise<AuthUnlinkResponse> {
    return this.request("DELETE", "/api/v1/auth/telegram", authUnlinkResponseSchema);
  }

  async getClinicFeatures(): Promise<ClinicFeaturesResponse> {
    return this.request("GET", "/api/v1/features", clinicFeaturesResponseSchema);
  }

  async getClinicSettings(): Promise<ClinicSettings> {
    return this.request("GET", "/api/v1/clinic/settings", clinicSettingsSchema);
  }

  async updateClinicSettings(body: ClinicSettingsUpdate): Promise<ClinicSettings> {
    const payload = clinicSettingsUpdateSchema.parse(body);
    return this.request("PATCH", "/api/v1/clinic/settings", clinicSettingsSchema, payload);
  }

  async listServices(): Promise<Service[]> {
    const data = await this.requestRaw("GET", "/api/v1/clinic/services");
    return serviceSchema.array().parse(data);
  }

  async createService(body: ServiceCreate): Promise<Service> {
    const payload = serviceCreateSchema.parse(body);
    return this.request("POST", "/api/v1/clinic/services", serviceSchema, payload);
  }

  async updateService(id: string, body: ServiceUpdate): Promise<Service> {
    const payload = serviceUpdateSchema.parse(body);
    return this.request(
      "PATCH",
      `/api/v1/clinic/services/${encodeURIComponent(id)}`,
      serviceSchema,
      payload,
    );
  }

  async deleteService(id: string): Promise<{ ok: true }> {
    const data = await this.requestRaw(
      "DELETE",
      `/api/v1/clinic/services/${encodeURIComponent(id)}`,
    );
    return data as { ok: true };
  }

  async getWorkingHours(): Promise<WorkingHoursList> {
    return this.request("GET", "/api/v1/clinic/working-hours", workingHoursListSchema);
  }

  async updateWorkingHours(body: WorkingHoursUpdate): Promise<WorkingHoursList> {
    const payload = workingHoursUpdateSchema.parse(body);
    return this.request("PUT", "/api/v1/clinic/working-hours", workingHoursListSchema, payload);
  }

  async listPatients(query: Partial<PatientListQuery> = {}): Promise<PatientListResponse> {
    const params = new URLSearchParams();
    if (query.q) params.set("q", query.q);
    if (query.filter) params.set("filter", query.filter);
    if (query.cursor) params.set("cursor", query.cursor);
    if (query.limit) params.set("limit", String(query.limit));
    const suffix = params.toString() ? `?${params}` : "";
    return this.request("GET", `/api/v1/patients${suffix}`, patientListResponseSchema);
  }

  async getPatient(id: string): Promise<PatientDetail> {
    return this.request(
      "GET",
      `/api/v1/patients/${encodeURIComponent(id)}`,
      patientDetailSchema,
    );
  }

  async createPatient(body: PatientCreate): Promise<Patient> {
    const payload = patientCreateSchema.parse(body);
    return this.request("POST", "/api/v1/patients", patientSchema, payload);
  }

  async updatePatient(id: string, body: PatientUpdate): Promise<Patient> {
    const payload = patientUpdateSchema.parse(body);
    return this.request(
      "PATCH",
      `/api/v1/patients/${encodeURIComponent(id)}`,
      patientSchema,
      payload,
    );
  }

  async mergePatient(id: string, body: PatientMerge): Promise<Patient> {
    const payload = patientMergeSchema.parse(body);
    return this.request(
      "POST",
      `/api/v1/patients/${encodeURIComponent(id)}/merge`,
      patientSchema,
      payload,
    );
  }

  async addPatientNote(id: string, body: PatientNoteCreate): Promise<PatientNote> {
    const payload = patientNoteCreateSchema.parse(body);
    return this.request(
      "POST",
      `/api/v1/patients/${encodeURIComponent(id)}/notes`,
      patientNoteSchema,
      payload,
    );
  }

  async deletePatientNote(id: string, noteId: string): Promise<{ ok: true }> {
    const data = await this.requestRaw(
      "DELETE",
      `/api/v1/patients/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}`,
    );
    return data as { ok: true };
  }

  async getTodayDashboard(): Promise<TodayDashboardResponse> {
    return this.request("GET", "/api/v1/dashboard/today", todayDashboardResponseSchema);
  }

  async listAppointments(
    query: Partial<AppointmentListQuery> = {},
  ): Promise<AppointmentListResponse> {
    const params = new URLSearchParams();
    if (query.from) params.set("from", query.from);
    if (query.to) params.set("to", query.to);
    if (query.patientId) params.set("patientId", query.patientId);
    if (query.status) params.set("status", query.status);
    const suffix = params.toString() ? `?${params}` : "";
    return this.request("GET", `/api/v1/appointments${suffix}`, appointmentListResponseSchema);
  }

  async getAppointmentSlots(query: AvailableSlotsQuery): Promise<AvailableSlotsResponse> {
    const params = new URLSearchParams({
      date: query.date,
      serviceId: query.serviceId,
    });
    return this.request(
      "GET",
      `/api/v1/appointments/slots?${params}`,
      availableSlotsResponseSchema,
    );
  }

  async createAppointment(body: AppointmentCreate): Promise<Appointment> {
    const payload = appointmentCreateSchema.parse(body);
    return this.request("POST", "/api/v1/appointments", appointmentSchema, payload);
  }

  async updateAppointment(id: string, body: AppointmentUpdate): Promise<Appointment> {
    const payload = appointmentUpdateSchema.parse(body);
    return this.request(
      "PATCH",
      `/api/v1/appointments/${encodeURIComponent(id)}`,
      appointmentSchema,
      payload,
    );
  }

  async updateAppointmentStatus(
    id: string,
    body: AppointmentStatusUpdate,
  ): Promise<Appointment> {
    const payload = appointmentStatusUpdateSchema.parse(body);
    return this.request(
      "PATCH",
      `/api/v1/appointments/${encodeURIComponent(id)}/status`,
      appointmentSchema,
      payload,
    );
  }

  async checkoutAppointment(id: string, body: AppointmentCheckout): Promise<Appointment> {
    const payload = appointmentCheckoutSchema.parse(body);
    return this.request(
      "PATCH",
      `/api/v1/appointments/${encodeURIComponent(id)}/checkout`,
      appointmentSchema,
      payload,
    );
  }

  async settleAppointmentDebt(
    id: string,
    body: AppointmentSettleDebt = {},
  ): Promise<Appointment> {
    const payload = appointmentSettleDebtSchema.parse(body);
    return this.request(
      "POST",
      `/api/v1/appointments/${encodeURIComponent(id)}/settle-debt`,
      appointmentSchema,
      payload,
    );
  }

  async getReportsSummary(query: Partial<ReportsSummaryQuery> = {}): Promise<ReportsSummary> {
    const params = new URLSearchParams();
    if (query.period) params.set("period", query.period);
    if (query.from) params.set("from", query.from);
    if (query.to) params.set("to", query.to);
    const suffix = params.toString() ? `?${params}` : "";
    return this.request("GET", `/api/v1/reports/summary${suffix}`, reportsSummarySchema);
  }

  async listConversations(query: {
    status?: ConversationListFilter;
    q?: string;
  } = {}): Promise<ConversationListResponse> {
    const params = new URLSearchParams();
    if (query.status) params.set("status", query.status);
    if (query.q) params.set("q", query.q);
    const suffix = params.toString() ? `?${params}` : "";
    return this.request("GET", `/api/v1/conversations${suffix}`, conversationListResponseSchema);
  }

  async getConversation(id: string): Promise<ConversationDetail> {
    return this.request(
      "GET",
      `/api/v1/conversations/${encodeURIComponent(id)}`,
      conversationDetailSchema,
    );
  }

  async replyToConversation(id: string, body: SendDoctorReply): Promise<MessageItem> {
    const payload = sendDoctorReplySchema.parse(body);
    return this.request(
      "POST",
      `/api/v1/conversations/${encodeURIComponent(id)}/messages`,
      messageItemSchema,
      payload,
    );
  }

  async toggleConversationHandoff(id: string, body: ToggleHandoff): Promise<Conversation> {
    const payload = toggleHandoffSchema.parse(body);
    return this.request(
      "POST",
      `/api/v1/conversations/${encodeURIComponent(id)}/handoff`,
      conversationSchema,
      payload,
    );
  }

  async simulateConversation(body: SimulateInboundMessage): Promise<ConversationDetail> {
    const payload = simulateInboundMessageSchema.parse(body);
    return this.request("POST", "/api/v1/conversations/simulate", conversationDetailSchema, payload);
  }

  async getNotificationSettings(): Promise<NotificationSettings> {
    return this.request("GET", "/api/v1/settings/notifications", notificationSettingsSchema);
  }

  async updateNotificationSettings(
    body: NotificationSettingsUpdate,
  ): Promise<NotificationSettings> {
    const payload = notificationSettingsUpdateSchema.parse(body);
    return this.request(
      "PATCH",
      "/api/v1/settings/notifications",
      notificationSettingsSchema,
      payload,
    );
  }

  async testNotificationSettings(): Promise<NotificationTestResponse> {
    return this.request("POST", "/api/v1/settings/notifications/test", notificationTestResponseSchema);
  }

  async getAiUsage(): Promise<AiUsageSummary> {
    return this.request("GET", "/api/v1/settings/ai-usage", aiUsageSummarySchema);
  }

  async getDoctorBotStatus(): Promise<DoctorBotStatus> {
    return this.request("GET", "/api/v1/notifications/doctor-bot/status", doctorBotStatusSchema);
  }

  async createDoctorBotLinkToken(): Promise<DoctorBotLinkTokenResponse> {
    return this.request(
      "POST",
      "/api/v1/notifications/doctor-bot/link-token",
      doctorBotLinkTokenResponseSchema,
    );
  }

  async testDoctorBot(): Promise<NotificationTestResponse> {
    return this.request("POST", "/api/v1/notifications/doctor-bot/test", notificationTestResponseSchema);
  }

  async unlinkDoctorBot(): Promise<DoctorBotUnlinkResponse> {
    return this.request("DELETE", "/api/v1/notifications/doctor-bot", doctorBotUnlinkResponseSchema);
  }

  async getAiStyleSettings(): Promise<AiStyleSettings> {
    return this.request("GET", "/api/v1/settings/ai-style", aiStyleSettingsSchema);
  }

  async analyzeAiStyleText(body: AiStyleAnalyzeText): Promise<AiStyleSettings> {
    const payload = aiStyleAnalyzeTextSchema.parse(body);
    return this.request("POST", "/api/v1/settings/ai-style/analyze-text", aiStyleSettingsSchema, payload);
  }

  async importAiStyleTelegram(body: AiStyleImportTelegram): Promise<AiStyleSettings> {
    const payload = aiStyleImportTelegramSchema.parse(body);
    return this.request(
      "POST",
      "/api/v1/settings/ai-style/import-telegram",
      aiStyleSettingsSchema,
      payload,
    );
  }

  async refreshAiStyleLive(): Promise<AiStyleSettings> {
    return this.request("POST", "/api/v1/settings/ai-style/refresh-live", aiStyleSettingsSchema);
  }

  async updateAiStyleSettings(body: AiStylePatch): Promise<AiStyleSettings> {
    const payload = aiStylePatchSchema.parse(body);
    return this.request("PATCH", "/api/v1/settings/ai-style", aiStyleSettingsSchema, payload);
  }

  async getTelegramConnection(): Promise<TelegramConnection> {
    return this.request("GET", "/api/v1/channels/telegram", telegramConnectionSchema);
  }

  async createTelegramConnectToken(): Promise<TelegramConnectTokenResponse> {
    return this.request(
      "POST",
      "/api/v1/channels/telegram/connect-token",
      telegramConnectTokenResponseSchema,
    );
  }

  async linkTelegramConnection(body: TelegramLinkRequest): Promise<TelegramConnection> {
    const payload = telegramLinkRequestSchema.parse(body);
    return this.request("POST", "/api/v1/channels/telegram/link", telegramConnectionSchema, payload);
  }

  async testTelegramConnection(): Promise<TelegramConnectionTest> {
    return this.request("POST", "/api/v1/channels/telegram/test", telegramConnectionTestSchema);
  }

  async disconnectTelegramConnection(): Promise<TelegramConnection> {
    return this.request("DELETE", "/api/v1/channels/telegram", telegramConnectionSchema);
  }

  async getInstagramConnection(): Promise<InstagramConnection> {
    return this.request("GET", "/api/v1/channels/instagram/status", instagramConnectionSchema);
  }

  async getInstagramConnectUrl(): Promise<InstagramConnectUrl> {
    return this.request("GET", "/api/v1/channels/instagram/connect-url", instagramConnectUrlSchema);
  }

  async toggleInstagramConnection(body: InstagramToggle): Promise<InstagramConnection> {
    const payload = instagramToggleSchema.parse(body);
    return this.request("PATCH", "/api/v1/channels/instagram/toggle", instagramConnectionSchema, payload);
  }

  async testInstagramConnection(): Promise<InstagramConnectionTest> {
    return this.request("POST", "/api/v1/channels/instagram/test", instagramConnectionTestSchema);
  }

  async disconnectInstagramConnection(): Promise<InstagramConnection> {
    return this.request("DELETE", "/api/v1/channels/instagram", instagramConnectionSchema);
  }

  async getRecallStats() {
    return this.request("GET", "/api/v1/recall/stats", recallStatsSchema);
  }

  async getRecallTasks() {
    return this.request("GET", "/api/v1/recall/tasks", recallTaskListSchema);
  }

  async getRecallRules() {
    return this.request("GET", "/api/v1/recall/rules", recallRuleListSchema);
  }

  async getWaitlist() {
    return this.request("GET", "/api/v1/smart-calendar/waitlist", waitlistEntryListSchema);
  }

  async getSlotOffers() {
    return this.request("GET", "/api/v1/smart-calendar/offers", slotOfferListSchema);
  }

  async getSmartCalendarStats() {
    return this.request("GET", "/api/v1/smart-calendar/stats", smartCalendarStatsSchema);
  }

  async createRecallTask(body: RecallTaskCreate): Promise<RecallTask> {
    return this.request("POST", "/api/v1/recall/tasks", recallTaskSchema, recallTaskCreateSchema.parse(body));
  }

  async generateRecallTasks(): Promise<{ created: number }> {
    return this.request(
      "POST",
      "/api/v1/recall/generate",
      recallGenerateSchema,
    );
  }

  async sendRecallTask(id: string) {
    return this.request(
      "POST",
      `/api/v1/recall/tasks/${encodeURIComponent(id)}/send`,
      recallDeliverySchema,
    );
  }

  async previewRecallTask(id: string): Promise<{ message: string }> {
    return this.request(
      "POST",
      `/api/v1/recall/tasks/${encodeURIComponent(id)}/preview`,
      recallPreviewSchema,
    );
  }

  async updateRecallTask(id: string, body: RecallTaskAction): Promise<RecallTask> {
    return this.request(
      "PATCH",
      `/api/v1/recall/tasks/${encodeURIComponent(id)}`,
      recallTaskSchema,
      recallTaskActionSchema.parse(body),
    );
  }

  async updateRecallRule(reason: string, body: RecallRuleUpdate): Promise<RecallRule> {
    return this.request(
      "PATCH",
      `/api/v1/recall/rules/${encodeURIComponent(reason)}`,
      recallRuleSchema,
      recallRuleUpdateSchema.parse(body),
    );
  }

  async getRecallPreferences() {
    return this.request("GET", "/api/v1/recall/preferences", recallPreferenceListSchema);
  }

  async updateRecallPreferences(
    patientId: string,
    body: RecallPreferences,
  ): Promise<RecallPreferences> {
    return this.request(
      "PATCH",
      `/api/v1/recall/patients/${encodeURIComponent(patientId)}/preferences`,
      recallPreferencesSchema,
      recallPreferencesSchema.parse(body),
    );
  }

  async createWaitlistEntry(body: WaitlistCreate): Promise<WaitlistEntry> {
    return this.request(
      "POST",
      "/api/v1/smart-calendar/waitlist",
      waitlistEntrySchema,
      waitlistCreateSchema.parse(body),
    );
  }

  async updateWaitlistStatus(
    id: string,
    status: "waiting" | "eligible" | "paused" | "cancelled",
  ): Promise<WaitlistEntry> {
    return this.request(
      "PATCH",
      `/api/v1/smart-calendar/waitlist/${encodeURIComponent(id)}/status`,
      waitlistEntrySchema,
      { status },
    );
  }

  async createSlotOffer(body: SlotOfferCreate): Promise<SlotOffer> {
    return this.request(
      "POST",
      "/api/v1/smart-calendar/offers",
      slotOfferSchema,
      slotOfferCreateSchema.parse(body),
    );
  }

  private async request<T>(
    method: string,
    path: string,
    schema: { parse(data: unknown): T },
    body?: unknown,
  ): Promise<T> {
    const data = await this.requestRaw(method, path, body);
    return schema.parse(data);
  }

  private async requestRaw(method: string, path: string, body?: unknown): Promise<unknown> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      "X-Requested-With": "XMLHttpRequest",
    };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (this.accessToken) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }
    const response = await this.fetchFn(`${this.baseUrl}${path}`, {
      method,
      headers,
      credentials: this.credentials,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      let message = `Request failed with status ${response.status}`;
      let errorBody: unknown;
      try {
        errorBody = await response.json();
        const payload = errorBody as { message?: unknown };
        if (typeof payload.message === "string" && payload.message.trim()) {
          message = payload.message;
        } else if (Array.isArray(payload.message) && typeof payload.message[0] === "string") {
          message = payload.message[0];
        } else if (
          payload.message &&
          typeof payload.message === "object" &&
          payload.message !== null &&
          "code" in payload.message
        ) {
          errorBody = payload.message;
          message = String((payload.message as { code: string }).code);
        } else if (
          errorBody &&
          typeof errorBody === "object" &&
          errorBody !== null &&
          "code" in errorBody
        ) {
          message = String((errorBody as { code: string }).code);
        }
      } catch {
        // Keep default message when body is empty or non-JSON.
      }
      throw new ApiError(response.status, message, errorBody);
    }
    return response.json();
  }
}
