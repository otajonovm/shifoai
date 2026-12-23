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
  authLoginRequestSchema,
  authLogoutResponseSchema,
  authMeResponseSchema,
  authSessionSchema,
  telegramMiniAppLoginRequestSchema,
  type AuthLoginRequest,
  type AuthLogoutResponse,
  type AuthMeResponse,
  type AuthSession,
  type TelegramMiniAppLoginRequest,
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
    const session = await this.auth.login(body.identifier, body.password, req.ip);
    this.setRefreshCookie(res, session.refreshToken);
    return authSessionSchema.parse({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      user: session.user,
    });
  }

  @Post("telegram-mini-app")
  async telegramMiniApp(
    @Body(new ZodPipe(telegramMiniAppLoginRequestSchema)) body: TelegramMiniAppLoginRequest,
  ): Promise<AuthSession> {
    return authSessionSchema.parse(await this.auth.loginTelegramMiniApp(body.initData));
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
