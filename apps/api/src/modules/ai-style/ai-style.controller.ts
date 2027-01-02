import { Body, Controller, Get, Patch, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import {
  aiStyleAnalyzeTextSchema,
  aiStyleImportTelegramSchema,
  aiStylePatchSchema,
  aiStyleSettingsSchema,
  type AiStyleAnalyzeText,
  type AiStyleImportTelegram,
  type AiStylePatch,
  type AiStyleSettings,
} from "@shifoai/schemas";
import { assertAuthCsrf } from "../../auth/csrf.js";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { FeatureGuard } from "../../features/feature.guard.js";
import { RequireFeature } from "../../features/require-feature.decorator.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { AiStyleService } from "./ai-style.service.js";

@Controller("settings/ai-style")
@UseGuards(TenantGuard, FeatureGuard)
@RequireFeature("ai_style_learning")
export class AiStyleController {
  constructor(private readonly style: AiStyleService) {}

  @Get()
  async get(@CurrentTenant() tenant: TenantContext): Promise<AiStyleSettings> {
    return aiStyleSettingsSchema.parse(await this.style.getSettings(tenant.clinicId));
  }

  @Post("analyze-text")
  async analyzeText(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
    @Body(new ZodPipe(aiStyleAnalyzeTextSchema)) body: AiStyleAnalyzeText,
  ): Promise<AiStyleSettings> {
    assertAuthCsrf(req);
    return aiStyleSettingsSchema.parse(
      await this.style.analyzeText(tenant.clinicId, tenant.userId, body.text),
    );
  }

  @Post("import-telegram")
  async importTelegram(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
    @Body(new ZodPipe(aiStyleImportTelegramSchema)) body: AiStyleImportTelegram,
  ): Promise<AiStyleSettings> {
    assertAuthCsrf(req);
    return aiStyleSettingsSchema.parse(
      await this.style.importTelegram(
        tenant.clinicId,
        tenant.userId,
        body.exportJson,
        body.senderName,
      ),
    );
  }

  @Post("refresh-live")
  async refreshLive(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<AiStyleSettings> {
    assertAuthCsrf(req);
    return aiStyleSettingsSchema.parse(
      await this.style.refreshLive(tenant.clinicId, tenant.userId),
    );
  }

  @Patch()
  async patch(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
    @Body(new ZodPipe(aiStylePatchSchema)) body: AiStylePatch,
  ): Promise<AiStyleSettings> {
    assertAuthCsrf(req);
    return aiStyleSettingsSchema.parse(
      await this.style.patch(tenant.clinicId, tenant.userId, body),
    );
  }
}
