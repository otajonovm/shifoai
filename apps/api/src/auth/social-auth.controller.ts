import {
  Body,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import type { Request, Response } from "express";
import {
  authMethodsResponseSchema,
  authProvidersResponseSchema,
  authSessionSchema,
  authUnlinkResponseSchema,
  googleLinkStartResponseSchema,
  oauthExchangeRequestSchema,
  telegramLoginWidgetRequestSchema,
  telegramWebLoginStartResponseSchema,
  telegramWebLoginStatusQuerySchema,
  telegramWebLoginStatusResponseSchema,
  type AuthMethodsResponse,
  type AuthProvidersResponse,
  type AuthSession,
  type AuthUnlinkResponse,
  type GoogleLinkStartResponse,
  type OauthExchangeRequest,
  type TelegramLoginWidgetRequest,
  type TelegramWebLoginStartResponse,
  type TelegramWebLoginStatusResponse,
} from "@shifoai/schemas";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuthService } from "./auth.service.js";
import { assertAuthCsrf } from "./csrf.js";
import { CurrentTenant, type TenantContext } from "./current-tenant.decorator.js";
import { SocialAuthService } from "./social-auth.service.js";
import { TenantGuard } from "./tenant.guard.js";

@Controller("auth")
export class SocialAuthController {
  constructor(
    private readonly social: SocialAuthService,
    private readonly auth: AuthService,
  ) {}

  @Get("providers")
  async providers(): Promise<AuthProvidersResponse> {
    return authProvidersResponseSchema.parse(await this.social.providers());
  }

  @Get("google/start")
  async googleStart(@Req() req: Request, @Res() res: Response): Promise<void> {
    const url = await this.social.startGoogle({ purpose: "login", ip: req.ip });
    res.redirect(url);
  }

  @Get("google/callback")
  async googleCallback(
    @Query("code") code: string | undefined,
    @Query("state") state: string | undefined,
    @Query("error") error: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const redirect = await this.social.finishGoogleCallback({ code, state, error });
    res.redirect(redirect);
  }

  @Post("oauth/exchange")
  async oauthExchange(
    @Body(new ZodPipe(oauthExchangeRequestSchema)) body: OauthExchangeRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const session = await this.social.exchangeOauthCode(body.code, body.clinicSlug);
    this.setRefreshCookie(res, session.refreshToken);
    return authSessionSchema.parse({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      user: session.user,
    });
  }

  @Post("telegram-login")
  async telegramLogin(
    @Body(new ZodPipe(telegramLoginWidgetRequestSchema)) body: TelegramLoginWidgetRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const session = await this.social.loginWithTelegramWidget(body, req.ip);
    this.setRefreshCookie(res, session.refreshToken);
    return authSessionSchema.parse({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      user: session.user,
    });
  }

  @Post("telegram-login/start")
  async telegramLoginStart(@Req() req: Request): Promise<TelegramWebLoginStartResponse> {
    return telegramWebLoginStartResponseSchema.parse(await this.social.startTelegramWebLogin(req.ip));
  }

  @Get("telegram-login/status")
  async telegramLoginStatus(
    @Query(new ZodPipe(telegramWebLoginStatusQuerySchema)) query: { token: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TelegramWebLoginStatusResponse> {
    const result = await this.social.telegramWebLoginStatus(query.token, req.ip);
    if (result.status === "ready" && result.refreshToken) {
      this.setRefreshCookie(res, result.refreshToken);
    }
    return telegramWebLoginStatusResponseSchema.parse(
      result.status === "ready"
        ? { status: "ready", session: result.session }
        : result.status === "rejected"
          ? { status: "rejected", message: result.message }
          : { status: "pending" },
    );
  }

  @Get("methods")
  @UseGuards(TenantGuard)
  async methods(@CurrentTenant() tenant: TenantContext): Promise<AuthMethodsResponse> {
    return authMethodsResponseSchema.parse(await this.social.methods(tenant.userId, tenant.clinicId));
  }

  @Post("google/link")
  @UseGuards(TenantGuard)
  async googleLink(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<GoogleLinkStartResponse> {
    assertAuthCsrf(req);
    const url = await this.social.startGoogle({
      purpose: "link",
      userId: tenant.userId,
      clinicId: tenant.clinicId,
      ip: req.ip,
    });
    return googleLinkStartResponseSchema.parse({ url });
  }

  @Delete("google")
  @UseGuards(TenantGuard)
  async unlinkGoogle(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<AuthUnlinkResponse> {
    assertAuthCsrf(req);
    return authUnlinkResponseSchema.parse(await this.social.unlinkGoogle(tenant.userId, tenant.clinicId));
  }

  @Delete("telegram")
  @UseGuards(TenantGuard)
  async unlinkTelegram(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<AuthUnlinkResponse> {
    assertAuthCsrf(req);
    return authUnlinkResponseSchema.parse(
      await this.social.unlinkTelegram(tenant.userId, tenant.clinicId),
    );
  }

  private setRefreshCookie(res: Response, refreshToken: string): void {
    const cookie = this.auth.refreshCookieOptions();
    res.cookie(cookie.name, refreshToken, {
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      sameSite: cookie.sameSite,
      path: cookie.path,
      maxAge: cookie.maxAge,
    });
  }
}
