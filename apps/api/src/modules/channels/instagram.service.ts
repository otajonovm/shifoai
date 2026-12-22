import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  buildInstagramAuthorizeUrl,
  buildInstagramUnifiedAuthorizeUrl,
  exchangeInstagramAuthCode,
  exchangeInstagramLongLivedToken,
  exchangeInstagramUnifiedAuthCode,
  fetchInstagramProfile,
  instagramTokenExpiresAt,
  resolveInstagramUnifiedAccount,
  sendInstagramTextMessage,
  subscribeInstagramUnifiedWebhooks,
  subscribeInstagramWebhooks,
} from "@shifoai/channels";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type {
  InstagramConnection,
  InstagramConnectionTest,
  InstagramConnectUrl,
} from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import {
  instagramRedirectUri,
  instagramSettingsRedirect,
  instagramWebhookUrl,
  readDataEncryptionKey,
  readMetaAppConfig,
  sanitizeInstagramOAuthError,
  signInstagramOAuthState,
  verifyInstagramOAuthState,
} from "./instagram-state.js";
import { openInstagramToken, sealInstagramToken } from "./instagram-token.js";

type FetchLike = typeof fetch;

@Injectable()
export class InstagramChannelService {
  private readonly logger = new Logger(InstagramChannelService.name);
  private fetchFn: FetchLike = fetch;

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  useFetch(fetchFn: FetchLike): void {
    this.fetchFn = fetchFn;
  }

  isConfigured(): boolean {
    return readMetaAppConfig().configured;
  }

  async getStatus(clinicId: string): Promise<InstagramConnection> {
    const meta = readMetaAppConfig();
    const row = await withClinic(this.prisma, clinicId, async (tx) => {
      const clinic = await tx.clinic.findUnique({ where: { id: clinicId }, select: { id: true } });
      if (!clinic) throw new NotFoundException();
      return tx.instagramConnection.findUnique({ where: { clinicId } });
    });
    const connected = row?.status === "connected" && Boolean(row.accessTokenEnc);
    return {
      configured: meta.configured,
      webhookUrl: instagramWebhookUrl(),
      redirectUri: instagramRedirectUri(),
      connected,
      isEnabled: connected ? Boolean(row?.isEnabled) : false,
      username: row?.username ?? null,
      igAccountId: row?.igAccountId ?? null,
      tokenExpiresAt: row?.tokenExpiresAt?.toISOString() ?? null,
      lastWebhookAt: row?.lastWebhookAt?.toISOString() ?? null,
      status: row?.status ?? "disconnected",
      displayName: row?.displayName ?? null,
    };
  }

  createConnectUrl(clinicId: string): InstagramConnectUrl {
    const meta = readMetaAppConfig();
    if (!meta.configured) {
      throw new ServiceUnavailableException("Meta ilovasi hali sozlanmagan.");
    }
    if (!readDataEncryptionKey()) {
      throw new ServiceUnavailableException("Shifrlash kaliti sozlanmagan.");
    }
    const state = signInstagramOAuthState(clinicId);
    const redirectUri = instagramRedirectUri();
    return {
      url: meta.unifiedLogin
        ? buildInstagramUnifiedAuthorizeUrl({
            appId: meta.appId,
            configId: meta.loginConfigId,
            redirectUri,
            state,
          })
        : buildInstagramAuthorizeUrl({
            appId: meta.appId,
            redirectUri,
            state,
          }),
    };
  }

  async handleCallback(query: {
    code?: string;
    state?: string;
    error?: string;
  }): Promise<string> {
    if (query.error) {
      const canceled = query.error === "access_denied" || query.error === "user_denied";
      return instagramSettingsRedirect({
        error: sanitizeInstagramOAuthError(canceled ? "access_denied" : "oauth_failed"),
      });
    }
    const verified = verifyInstagramOAuthState(query.state);
    if (!verified) {
      return instagramSettingsRedirect({ error: "invalid_state" });
    }
    const meta = readMetaAppConfig();
    const key = readDataEncryptionKey();
    if (!meta.configured) {
      return instagramSettingsRedirect({ error: "not_configured" });
    }
    if (!key) {
      return instagramSettingsRedirect({ error: "encryption_unconfigured" });
    }
    const code = query.code?.replace(/#_$/, "").trim();
    if (!code) {
      return instagramSettingsRedirect({ error: "oauth_failed" });
    }

    try {
      const connected = meta.unifiedLogin
        ? await this.completeUnifiedLogin(meta, code)
        : await this.completeInstagramLogin(meta, code);
      const taken = await this.clinicIdForAccount(connected.profile.igAccountId);
      if (taken && taken !== verified.clinicId) {
        return instagramSettingsRedirect({ error: "account_in_use" });
      }
      const sealed = sealInstagramToken(connected.accessToken, key);

      await withClinic(this.prisma, verified.clinicId, async (tx) => {
        const clinic = await tx.clinic.findUnique({
          where: { id: verified.clinicId },
          select: { id: true },
        });
        if (!clinic) throw new NotFoundException();
        await tx.instagramConnection.upsert({
          where: { clinicId: verified.clinicId },
          create: {
            clinicId: verified.clinicId,
            igAccountId: connected.profile.igAccountId,
            igUserId: connected.profile.igUserId ?? connected.userId,
            username: connected.profile.username,
            displayName: connected.profile.displayName,
            accessTokenEnc: sealed,
            tokenExpiresAt: connected.expiresAt,
            status: "connected",
            isEnabled: true,
            webhookSubscribed: connected.subscribed,
          },
          update: {
            igAccountId: connected.profile.igAccountId,
            igUserId: connected.profile.igUserId ?? connected.userId,
            username: connected.profile.username,
            displayName: connected.profile.displayName,
            accessTokenEnc: sealed,
            tokenExpiresAt: connected.expiresAt,
            status: "connected",
            isEnabled: true,
            webhookSubscribed: connected.subscribed,
          },
        });
        await tx.auditLog.create({
          data: {
            clinicId: verified.clinicId,
            actorType: "doctor",
            actorId: verified.clinicId,
            action: "channel.instagram.connect",
            entityType: "instagram_connection",
            entityId: verified.clinicId,
            metadata: { webhookSubscribed: connected.subscribed },
          },
        });
      });
      return instagramSettingsRedirect({ connected: "1" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message === "instagram_profile_failed") {
        return instagramSettingsRedirect({ error: "profile_failed" });
      }
      return instagramSettingsRedirect({ error: "token_exchange_failed" });
    }
  }

  async toggle(clinicId: string, actorId: string, isEnabled: boolean): Promise<InstagramConnection> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.instagramConnection.findUnique({ where: { clinicId } });
      if (!row || row.status !== "connected") {
        throw new BadRequestException("Instagram hali ulanmagan.");
      }
      await tx.instagramConnection.update({
        where: { clinicId },
        data: { isEnabled },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "channel.instagram.toggle",
          entityType: "instagram_connection",
          entityId: clinicId,
          metadata: { isEnabled },
        },
      });
    });
    return this.getStatus(clinicId);
  }

  async disconnect(clinicId: string, actorId: string): Promise<InstagramConnection> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.instagramConnection.findUnique({ where: { clinicId } });
      if (!row) return;
      await tx.instagramConnection.update({
        where: { clinicId },
        data: {
          status: "disconnected",
          isEnabled: false,
          accessTokenEnc: null,
          tokenExpiresAt: null,
          webhookSubscribed: false,
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: "channel.instagram.disconnect",
          entityType: "instagram_connection",
          entityId: clinicId,
          metadata: { disconnected: true },
        },
      });
    });
    return this.getStatus(clinicId);
  }

  async testConnection(clinicId: string): Promise<InstagramConnectionTest> {
    const status = await this.getStatus(clinicId);
    if (!status.configured) {
      return {
        ok: false,
        username: status.username,
        igAccountId: status.igAccountId,
        status: status.status,
        message: "Meta ilovasi hali sozlanmagan.",
      };
    }
    const token = await this.readAccessToken(clinicId);
    if (!token) {
      return {
        ok: false,
        username: null,
        igAccountId: null,
        status: "disconnected",
        message: "Instagram hali ulanmagan.",
      };
    }
    try {
      const meta = readMetaAppConfig();
      const profile = meta.unifiedLogin
        ? await resolveInstagramUnifiedAccount(this.fetchFn, {
            accessToken: token,
            appId: meta.appId,
            appSecret: meta.appSecret,
            preferredIgAccountId: status.igAccountId,
          })
        : await fetchInstagramProfile(this.fetchFn, token);
      await withClinic(this.prisma, clinicId, async (tx) => {
        await tx.instagramConnection.update({
          where: { clinicId },
          data: {
            username: profile.username,
            displayName: profile.displayName,
            status: "connected",
          },
        });
      });
      return {
        ok: true,
        username: profile.username,
        igAccountId: profile.igAccountId,
        status: "connected",
        message: "Instagram ulanishi tasdiqlandi.",
      };
    } catch {
      await withClinic(this.prisma, clinicId, async (tx) => {
        await tx.instagramConnection.update({
          where: { clinicId },
          data: { status: "error" },
        });
      });
      return {
        ok: false,
        username: status.username,
        igAccountId: status.igAccountId,
        status: "error",
        message: "Instagram tokenini tekshirib bo'lmadi. Hisobni qayta ulang.",
      };
    }
  }

  async clinicIdForAccount(igAccountId: string): Promise<string | null> {
    if (!igAccountId) return null;
    const rows = await this.prisma.$queryRaw<Array<{ clinic_id: string }>>`
      SELECT clinic_id FROM instagram_lookup_account(${igAccountId})
    `;
    return rows[0]?.clinic_id ?? null;
  }

  async markWebhook(clinicId: string): Promise<void> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.instagramConnection.updateMany({
        where: { clinicId },
        data: { lastWebhookAt: new Date() },
      });
    });
  }

  async allowsAutomation(clinicId: string): Promise<boolean> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.instagramConnection.findUnique({ where: { clinicId } });
      return Boolean(row && row.status === "connected" && row.isEnabled && row.accessTokenEnc);
    });
  }

  async readAccessToken(clinicId: string): Promise<string | null> {
    const key = readDataEncryptionKey();
    if (!key) return null;
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.instagramConnection.findUnique({ where: { clinicId } });
      if (!row?.accessTokenEnc || row.status !== "connected") return null;
      try {
        return openInstagramToken(row.accessTokenEnc, key);
      } catch {
        return null;
      }
    });
  }

  async sendText(
    clinicId: string,
    recipientId: string,
    text: string,
  ): Promise<{ externalMessageId: string } | null> {
    const connection = await this.readConnectedAccount(clinicId);
    if (!connection) return null;
    return sendInstagramTextMessage(this.fetchFn, {
      accessToken: connection.accessToken,
      recipientId,
      text,
      igAccountId: connection.igAccountId,
    });
  }

  private async completeInstagramLogin(
    meta: ReturnType<typeof readMetaAppConfig>,
    code: string,
  ): Promise<{
    accessToken: string;
    userId: string | null;
    expiresAt: Date | null;
    subscribed: boolean;
    profile: { igAccountId: string; igUserId: string | null; username: string | null; displayName: string | null };
  }> {
    const shortLived = await exchangeInstagramAuthCode(this.fetchFn, {
      appId: meta.appId,
      appSecret: meta.appSecret,
      redirectUri: instagramRedirectUri(),
      code,
    });
    const longLived = await exchangeInstagramLongLivedToken(this.fetchFn, {
      appSecret: meta.appSecret,
      shortLivedToken: shortLived.accessToken,
    });
    const profile = await fetchInstagramProfile(this.fetchFn, longLived.accessToken);
    const subscribed = await subscribeInstagramWebhooks(this.fetchFn, longLived.accessToken);
    if (!subscribed) {
      this.logger.warn("Instagram webhook subscription was not confirmed");
    }
    return {
      accessToken: longLived.accessToken,
      userId: shortLived.userId,
      expiresAt: instagramTokenExpiresAt(longLived.expiresIn, 60),
      subscribed,
      profile,
    };
  }

  private async completeUnifiedLogin(
    meta: ReturnType<typeof readMetaAppConfig>,
    code: string,
  ): Promise<{
    accessToken: string;
    userId: string | null;
    expiresAt: Date | null;
    subscribed: boolean;
    profile: { igAccountId: string; igUserId: string | null; username: string | null; displayName: string | null };
  }> {
    const exchanged = await exchangeInstagramUnifiedAuthCode(this.fetchFn, {
      appId: meta.appId,
      appSecret: meta.appSecret,
      redirectUri: instagramRedirectUri(),
      code,
    });
    const profile = await resolveInstagramUnifiedAccount(this.fetchFn, {
      accessToken: exchanged.accessToken,
      appId: meta.appId,
      appSecret: meta.appSecret,
    });
    const subscribed = await subscribeInstagramUnifiedWebhooks(
      this.fetchFn,
      exchanged.accessToken,
      profile.igAccountId,
    );
    if (!subscribed) {
      this.logger.warn("Instagram webhook subscription was not confirmed");
    }
    return {
      accessToken: exchanged.accessToken,
      userId: exchanged.userId,
      expiresAt: instagramTokenExpiresAt(exchanged.expiresIn),
      subscribed,
      profile,
    };
  }

  private async readConnectedAccount(
    clinicId: string,
  ): Promise<{ accessToken: string; igAccountId: string } | null> {
    const key = readDataEncryptionKey();
    if (!key) return null;
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.instagramConnection.findUnique({ where: { clinicId } });
      if (!row?.accessTokenEnc || row.status !== "connected") return null;
      try {
        return {
          accessToken: openInstagramToken(row.accessTokenEnc, key),
          igAccountId: row.igAccountId,
        };
      } catch {
        return null;
      }
    });
  }
}
