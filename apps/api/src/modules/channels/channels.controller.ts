import { Body, Controller, Delete, Get, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import {
  telegramConnectTokenResponseSchema,
  telegramConnectionSchema,
  telegramConnectionTestSchema,
  telegramLinkRequestSchema,
  type TelegramConnectTokenResponse,
  type TelegramConnection,
  type TelegramConnectionTest,
  type TelegramLinkRequest,
} from "@shifoai/schemas";
import { assertAuthCsrf } from "../../auth/csrf.js";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { FeatureGuard } from "../../features/feature.guard.js";
import { RequireFeature } from "../../features/require-feature.decorator.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { ChannelsService } from "./channels.service.js";

@Controller("channels")
@UseGuards(TenantGuard, FeatureGuard)
@RequireFeature("telegram_channel")
export class ChannelsController {
  constructor(private readonly channels: ChannelsService) {}

  @Get("telegram")
  async getTelegram(@CurrentTenant() tenant: TenantContext): Promise<TelegramConnection> {
    return telegramConnectionSchema.parse(await this.channels.getStatus(tenant.clinicId));
  }

  @Post("telegram/connect-token")
  async connectToken(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<TelegramConnectTokenResponse> {
    assertAuthCsrf(req);
    return telegramConnectTokenResponseSchema.parse(
      await this.channels.createConnectToken(tenant.clinicId, tenant.userId),
    );
  }

  @Post("telegram/link")
  async link(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
    @Body(new ZodPipe(telegramLinkRequestSchema)) body: TelegramLinkRequest,
  ): Promise<TelegramConnection> {
    assertAuthCsrf(req);
    return telegramConnectionSchema.parse(
      await this.channels.linkManual(tenant.clinicId, tenant.userId, body),
    );
  }

  @Post("telegram/test")
  async test(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<TelegramConnectionTest> {
    assertAuthCsrf(req);
    return telegramConnectionTestSchema.parse(await this.channels.testConnection(tenant.clinicId));
  }

  @Delete("telegram")
  async disconnect(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<TelegramConnection> {
    assertAuthCsrf(req);
    return telegramConnectionSchema.parse(
      await this.channels.disconnect(tenant.clinicId, tenant.userId),
    );
  }
}
