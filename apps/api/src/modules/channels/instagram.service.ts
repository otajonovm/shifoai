import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  buildInstagramAuthorizeUrl,
  exchangeInstagramAuthCode,
  exchangeInstagramLongLivedToken,
  fetchInstagramProfile,
  sendInstagramTextMessage,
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
    return {
      url: buildInstagramAuthorizeUrl({
        appId: meta.appId,
        redirectUri: instagramRedirectUri(),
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
      return instagramSettingsRedirect({
        error: sanitizeInstagramOAuthError(query.error === "access_denied" ? "access_denied" : "oauth_failed"),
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
      const taken = await this.clinicIdForAccount(profile.igAccountId);
      if (taken && taken !== verified.clinicId) {
        return instagramSettingsRedirect({ error: "account_in_use" });
      }
      const expiresAt =
        longLived.expiresIn && longLived.expiresIn > 0
          ? new Date(Date.now() + longLived.expiresIn * 1000)
          : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
      const subscribed = await subscribeInstagramWebhooks(this.fetchFn, longLived.accessToken);
      const sealed = sealInstagramToken(longLived.accessToken, key);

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
            igAccountId: profile.igAccountId,
            igUserId: profile.igUserId ?? shortLived.userId,
            username: profile.username,
            displayName: profile.displayName,
            accessTokenEnc: sealed,
            tokenExpiresAt: expiresAt,
            status: "connected",
            isEnabled: true,
            webhookSubscribed: subscribed,
          },
          update: {
            igAccountId: profile.igAccountId,
            igUserId: profile.igUserId ?? shortLived.userId,
            username: profile.username,
            displayName: profile.displayName,
            accessTokenEnc: sealed,
            tokenExpiresAt: expiresAt,
            status: "connected",
            isEnabled: true,
            webhookSubscribed: subscribed,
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
            metadata: { webhookSubscribed: subscribed },
          },
        });
      });
      return instagramSettingsRedirect({ connected: "1" });
    } catch {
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
      const profile = await fetchInstagramProfile(this.fetchFn, token);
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
    const token = await this.readAccessToken(clinicId);
    if (!token) return null;
    return sendInstagramTextMessage(this.fetchFn, {
      accessToken: token,
      recipientId,
      text,
    });
  }
}
