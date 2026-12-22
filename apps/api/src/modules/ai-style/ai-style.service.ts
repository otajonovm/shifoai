import {
  BadRequestException,
  Inject,
  Injectable,
} from "@nestjs/common";
import {
  analyzeDoctorStyle,
  estimateCostUsd,
  parseStyleProfile,
  parseTelegramExportJson,
  splitPastedStyleSamples,
  STYLE_LIVE_REFRESH_MIN_NEW,
  STYLE_SAMPLE_MIN,
  TELEGRAM_EXPORT_MAX_BYTES,
  type StyleProfile,
} from "@shifoai/ai";
import { withClinic, type PrismaClient } from "@shifoai/db";
import type { AiStylePatch, AiStyleSettings } from "@shifoai/schemas";
import { PRISMA } from "../../common/prisma.module.js";
import { AiService } from "../ai/ai.service.js";
import { ChannelsService } from "../channels/channels.service.js";

function asProfile(value: unknown): StyleProfile | null {
  return parseStyleProfile(value);
}

function asJson(profile: StyleProfile): {
  greetingHabits: string;
  formality: StyleProfile["formality"];
  averageMessageLength: StyleProfile["averageMessageLength"];
  emojiUsage: StyleProfile["emojiUsage"];
  languageMix: StyleProfile["languageMix"];
  signaturePhrases: string[];
  closingStyle: string;
  toneSummary: string;
  examples: string[];
} {
  return {
    greetingHabits: profile.greetingHabits,
    formality: profile.formality,
    averageMessageLength: profile.averageMessageLength,
    emojiUsage: profile.emojiUsage,
    languageMix: profile.languageMix,
    signaturePhrases: [...profile.signaturePhrases],
    closingStyle: profile.closingStyle,
    toneSummary: profile.toneSummary,
    examples: [...profile.examples],
  };
}

function toSettings(row: {
  enabled: boolean;
  profileJson: unknown;
  customNotes: string | null;
  sampleCount: number;
  updatedAt: Date;
} | null, liveReplyCount: number): AiStyleSettings {
  return {
    enabled: row?.enabled ?? false,
    profile: row ? asProfile(row.profileJson) : null,
    customNotes: row?.customNotes ?? null,
    sampleCount: row?.sampleCount ?? 0,
    updatedAt: row?.updatedAt.toISOString() ?? null,
    liveRepliesAvailable: liveReplyCount >= STYLE_SAMPLE_MIN,
    liveReplyCount,
  };
}

@Injectable()
export class AiStyleService {
  private readonly refreshing = new Set<string>();

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly ai: AiService,
    private readonly channels: ChannelsService,
  ) {}

  async getSettings(clinicId: string): Promise<AiStyleSettings> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const [row, liveReplyCount] = await Promise.all([
        tx.clinicStyleProfile.findUnique({ where: { clinicId } }),
        tx.message.count({
          where: { clinicId, senderType: "doctor", body: { not: null } },
        }),
      ]);
      return toSettings(row, liveReplyCount);
    });
  }

  async loadPromptStyle(clinicId: string): Promise<{
    enabled: boolean;
    customNotes: string | null;
    profile: StyleProfile;
  } | null> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const row = await tx.clinicStyleProfile.findUnique({ where: { clinicId } });
      const profile = row ? asProfile(row.profileJson) : null;
      if (!row || !profile) return null;
      return { enabled: row.enabled, customNotes: row.customNotes, profile };
    });
  }

  async analyzeText(clinicId: string, actorId: string, text: string): Promise<AiStyleSettings> {
    const samples = splitPastedStyleSamples(text);
    return this.analyzeAndSave(clinicId, actorId, samples, "ai_style.analyze_text");
  }

  async importTelegram(
    clinicId: string,
    actorId: string,
    exportJson: string | Record<string, unknown>,
    senderName?: string,
  ): Promise<AiStyleSettings> {
    const raw = typeof exportJson === "string" ? exportJson : JSON.stringify(exportJson);
    if (Buffer.byteLength(raw, "utf8") > TELEGRAM_EXPORT_MAX_BYTES) {
      throw new BadRequestException("Telegram eksporti 5 MB dan katta.");
    }
    const ownerId = await this.channels.resolveBusinessOwnerTelegramId(clinicId, null);
    let parsed;
    try {
      parsed = parseTelegramExportJson(raw, {
        senderName: senderName ?? null,
        ownerTelegramId: ownerId,
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "TELEGRAM_EXPORT_TOO_LARGE") {
        throw new BadRequestException("Telegram eksporti 5 MB dan katta.");
      }
      throw new BadRequestException("Telegram eksport JSON fayli o'qilmadi.");
    }
    if (parsed.samples.length < STYLE_SAMPLE_MIN) {
      throw new BadRequestException(
        "Eksportdan shifokor xabarlari topilmadi. Yuboruvchi ismini tekshiring.",
      );
    }
    return this.analyzeAndSave(clinicId, actorId, parsed.samples, "ai_style.import_telegram");
  }

  async refreshLive(clinicId: string, actorId: string): Promise<AiStyleSettings> {
    const samples = await this.loadLiveDoctorSamples(clinicId);
    if (samples.texts.length < STYLE_SAMPLE_MIN) {
      throw new BadRequestException(
        "Jonli shifokor javoblari hali yetarli emas. Avval Telegram yoki paneldan javob yozing.",
      );
    }
    return this.analyzeAndSave(
      clinicId,
      actorId,
      samples.texts,
      "ai_style.refresh_live",
      samples.knownNames,
    );
  }

  scheduleLiveRefresh(clinicId: string): void {
    if (this.refreshing.has(clinicId)) return;
    this.refreshing.add(clinicId);
    void this.maybeAutoRefresh(clinicId).finally(() => {
      this.refreshing.delete(clinicId);
    });
  }

  async patch(clinicId: string, actorId: string, input: AiStylePatch): Promise<AiStyleSettings> {
    await withClinic(this.prisma, clinicId, async (tx) => {
      if (input.reset) {
        await tx.clinicStyleProfile.upsert({
          where: { clinicId },
          create: {
            clinicId,
            enabled: false,
            profileJson: {},
            sampleCount: 0,
            customNotes: null,
          },
          update: {
            enabled: false,
            profileJson: {},
            sampleCount: 0,
            customNotes: null,
          },
        });
      } else {
        const existing = await tx.clinicStyleProfile.findUnique({ where: { clinicId } });
        const current = existing ? asProfile(existing.profileJson) : null;
        const nextProfile =
          input.toneSummary && current
            ? { ...current, toneSummary: input.toneSummary }
            : current;
        await tx.clinicStyleProfile.upsert({
          where: { clinicId },
          create: {
            clinicId,
            enabled: input.enabled ?? false,
            profileJson: nextProfile ? asJson(nextProfile) : {},
            sampleCount: existing?.sampleCount ?? 0,
            customNotes:
              input.customNotes === undefined ? null : input.customNotes,
          },
          update: {
            ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
            ...(input.customNotes !== undefined ? { customNotes: input.customNotes } : {}),
            ...(nextProfile ? { profileJson: asJson(nextProfile) } : {}),
          },
        });
      }
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: "doctor",
          actorId,
          action: input.reset ? "ai_style.reset" : "ai_style.update",
          entityType: "clinic_style_profile",
          entityId: clinicId,
          metadata: { reset: Boolean(input.reset) },
        },
      });
    });
    return this.getSettings(clinicId);
  }

  private async maybeAutoRefresh(clinicId: string): Promise<void> {
    try {
      const snapshot = await withClinic(this.prisma, clinicId, async (tx) => {
        const row = await tx.clinicStyleProfile.findUnique({ where: { clinicId } });
        const since = row?.updatedAt ?? new Date(0);
        const newCount = await tx.message.count({
          where: {
            clinicId,
            senderType: "doctor",
            body: { not: null },
            createdAt: { gt: since },
          },
        });
        const total = await tx.message.count({
          where: { clinicId, senderType: "doctor", body: { not: null } },
        });
        return { hasProfile: Boolean(row && asProfile(row.profileJson)), newCount, total };
      });
      const shouldRefresh = snapshot.hasProfile
        ? snapshot.newCount >= STYLE_LIVE_REFRESH_MIN_NEW
        : snapshot.total >= STYLE_SAMPLE_MIN;
      if (!shouldRefresh) return;
      await this.refreshLive(clinicId, "system");
    } catch {
      // Live learning must never break inbound Telegram handling.
    }
  }

  private async loadLiveDoctorSamples(clinicId: string): Promise<{
    texts: string[];
    knownNames: string[];
  }> {
    return withClinic(this.prisma, clinicId, async (tx) => {
      const rows = await tx.message.findMany({
        where: { clinicId, senderType: "doctor", body: { not: null } },
        orderBy: { createdAt: "desc" },
        take: 80,
        select: {
          body: true,
          conversation: {
            select: {
              externalUserName: true,
              patient: { select: { fullName: true } },
            },
          },
        },
      });
      const texts = rows
        .map((row) => row.body?.trim() ?? "")
        .filter((body) => body.length >= 2);
      const knownNames = [
        ...new Set(
          rows.flatMap((row) =>
            [row.conversation.patient?.fullName, row.conversation.externalUserName]
              .map((name) => name?.trim() ?? "")
              .filter((name) => name.length >= 3),
          ),
        ),
      ];
      return { texts, knownNames };
    });
  }

  private async analyzeAndSave(
    clinicId: string,
    actorId: string,
    samples: string[],
    action: string,
    knownNames: string[] = [],
  ): Promise<AiStyleSettings> {
    if (samples.length < STYLE_SAMPLE_MIN) {
      throw new BadRequestException("Kamida 3 ta shifokor javobi kerak.");
    }
    const names =
      knownNames.length > 0
        ? knownNames
        : await withClinic(this.prisma, clinicId, async (tx) => {
            const patients = await tx.patient.findMany({
              where: { clinicId, mergedIntoId: null },
              select: { fullName: true },
              take: 200,
            });
            return patients.map((patient) => patient.fullName);
          });

    const started = Date.now();
    const analysis = await analyzeDoctorStyle({
      samples,
      knownNames: names,
      provider: this.ai.llm,
    });
    const latencyMs = Date.now() - started;

    await withClinic(this.prisma, clinicId, async (tx) => {
      const existing = await tx.clinicStyleProfile.findUnique({ where: { clinicId } });
      await tx.clinicStyleProfile.upsert({
        where: { clinicId },
        create: {
          clinicId,
          enabled: true,
          profileJson: asJson(analysis.profile),
          sampleCount: analysis.sampleCount,
        },
        update: {
          enabled: existing?.enabled ?? true,
          profileJson: asJson(analysis.profile),
          sampleCount: analysis.sampleCount,
        },
      });
      await tx.aiRun.create({
        data: {
          clinicId,
          kind: "style_analyze",
          provider: analysis.provider,
          model: analysis.model,
          promptTokens: analysis.inputTokens,
          completionTokens: analysis.outputTokens,
          totalTokens: analysis.inputTokens + analysis.outputTokens,
          inputTokens: analysis.inputTokens,
          outputTokens: analysis.outputTokens,
          estimatedCostUsd: estimateCostUsd({
            provider: analysis.provider,
            promptTokens: analysis.inputTokens,
            completionTokens: analysis.outputTokens,
          }),
          latencyMs,
          status: "success",
        },
      });
      await tx.auditLog.create({
        data: {
          clinicId,
          actorType: actorId === "system" ? "system" : "doctor",
          actorId,
          action,
          entityType: "clinic_style_profile",
          entityId: clinicId,
          metadata: { sampleCount: analysis.sampleCount, fallback: analysis.usedFallback },
        },
      });
    });

    return this.getSettings(clinicId);
  }
}
