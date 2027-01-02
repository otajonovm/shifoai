import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import {
  instagramConnectionSchema,
  instagramConnectionTestSchema,
  instagramConnectUrlSchema,
  instagramToggleSchema,
  type InstagramConnection,
  type InstagramConnectionTest,
  type InstagramConnectUrl,
  type InstagramToggle,
} from "@shifoai/schemas";
import { assertAuthCsrf } from "../../auth/csrf.js";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { FeatureGuard } from "../../features/feature.guard.js";
import { RequireFeature } from "../../features/require-feature.decorator.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { InstagramChannelService } from "./instagram.service.js";

@Controller("channels/instagram")
export class InstagramChannelsController {
  constructor(@Inject(InstagramChannelService) private readonly instagram: InstagramChannelService) {}

  @Get("callback")
  async callback(
    @Query("code") code: string | undefined,
    @Query("state") state: string | undefined,
    @Query("error") error: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const location = await this.instagram.handleCallback({ code, state, error });
    res.redirect(location);
  }

  @Get("status")
  @UseGuards(TenantGuard, FeatureGuard)
  @RequireFeature("instagram_channel")
  async status(@CurrentTenant() tenant: TenantContext): Promise<InstagramConnection> {
    return instagramConnectionSchema.parse(await this.instagram.getStatus(tenant.clinicId));
  }

  @Get("connect-url")
  @UseGuards(TenantGuard, FeatureGuard)
  @RequireFeature("instagram_channel")
  connectUrl(@CurrentTenant() tenant: TenantContext): InstagramConnectUrl {
    return instagramConnectUrlSchema.parse(this.instagram.createConnectUrl(tenant.clinicId));
  }

  @Patch("toggle")
  @UseGuards(TenantGuard, FeatureGuard)
  @RequireFeature("instagram_channel")
  async toggle(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
    @Body(new ZodPipe(instagramToggleSchema)) body: InstagramToggle,
  ): Promise<InstagramConnection> {
    assertAuthCsrf(req);
    return instagramConnectionSchema.parse(
      await this.instagram.toggle(tenant.clinicId, tenant.userId, body.isEnabled),
    );
  }

  @Post("test")
  @UseGuards(TenantGuard, FeatureGuard)
  @RequireFeature("instagram_channel")
  async test(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<InstagramConnectionTest> {
    assertAuthCsrf(req);
    return instagramConnectionTestSchema.parse(await this.instagram.testConnection(tenant.clinicId));
  }

  @Delete()
  @UseGuards(TenantGuard, FeatureGuard)
  @RequireFeature("instagram_channel")
  async disconnect(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<InstagramConnection> {
    assertAuthCsrf(req);
    return instagramConnectionSchema.parse(
      await this.instagram.disconnect(tenant.clinicId, tenant.userId),
    );
  }
}
