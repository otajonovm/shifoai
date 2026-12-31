import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { parse as parseCookie } from "cookie";
import type { Request, Response } from "express";
import {
  authChangePasswordRequestSchema,
  authChangePasswordResponseSchema,
  authLoginRequestSchema,
  authLogoutResponseSchema,
  authMeResponseSchema,
  authSessionSchema,
  telegramWebAppAuthRequestSchema,
  telegramWebAppAuthResponseSchema,
  type AuthChangePasswordRequest,
  type AuthChangePasswordResponse,
  type AuthLoginRequest,
  type AuthLogoutResponse,
  type AuthMeResponse,
  type AuthSession,
  type TelegramWebAppAuthRequest,
  type TelegramWebAppAuthResponse,
} from "@shifoai/schemas";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuthService } from "./auth.service.js";
import { assertAuthCsrf } from "./csrf.js";
import { CurrentTenant, type TenantContext } from "./current-tenant.decorator.js";
import { TenantGuard } from "./tenant.guard.js";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("login")
  async login(
    @Body(new ZodPipe(authLoginRequestSchema)) body: AuthLoginRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    const session = await this.auth.login(body.identifier, body.password, req.ip, body.clinicSlug);
    this.setRefreshCookie(res, session.refreshToken);
    return authSessionSchema.parse({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      user: session.user,
    });
  }

  @Post("refresh")
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    assertAuthCsrf(req);
    const session = await this.auth.refresh(this.readRefreshCookie(req));
    this.setRefreshCookie(res, session.refreshToken);
    return authSessionSchema.parse({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      user: session.user,
    });
  }

  @Post("logout")
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthLogoutResponse> {
    assertAuthCsrf(req);
    const result = await this.auth.logout(this.readRefreshCookie(req));
    const cookie = this.auth.refreshCookieOptions();
    res.clearCookie(cookie.name, {
      httpOnly: cookie.httpOnly,
      secure: cookie.secure,
      sameSite: cookie.sameSite,
      path: cookie.path,
    });
    return authLogoutResponseSchema.parse(result);
  }

  @Get("me")
  @UseGuards(TenantGuard)
  async me(@CurrentTenant() tenant: TenantContext): Promise<AuthMeResponse> {
    return authMeResponseSchema.parse(await this.auth.me(tenant.userId, tenant.clinicId));
  }

  @Post("change-password")
  @UseGuards(TenantGuard)
  async changePassword(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(authChangePasswordRequestSchema)) body: AuthChangePasswordRequest,
    @Req() req: Request,
  ): Promise<AuthChangePasswordResponse> {
    assertAuthCsrf(req);
    return authChangePasswordResponseSchema.parse(
      await this.auth.changePassword(
        tenant.userId,
        tenant.clinicId,
        body.currentPassword,
        body.newPassword,
        this.readRefreshCookie(req),
      ),
    );
  }

  @Post("telegram-webapp")
  async telegramWebApp(
    @Body(new ZodPipe(telegramWebAppAuthRequestSchema)) body: TelegramWebAppAuthRequest,
  ): Promise<TelegramWebAppAuthResponse> {
    return telegramWebAppAuthResponseSchema.parse(await this.auth.loginWithTelegramWebApp(body.initData));
  }

  private readRefreshCookie(req: Request): string | undefined {
    const header = req.headers.cookie;
    if (!header) {
      return undefined;
    }
    const cookies = parseCookie(header);
    return cookies[this.auth.refreshCookieOptions().name];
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
