import { Body, Controller, Get, Post, Req, Res, UseGuards } from "@nestjs/common";
import { parse as parseCookie } from "cookie";
import type { Request, Response } from "express";
import {
  adminEnrollStartRequestSchema,
  adminEnrollStartResponseSchema,
  adminMeResponseSchema,
  adminPasswordLoginRequestSchema,
  adminPasswordLoginResponseSchema,
  adminSessionSchema,
  adminTotpRequestSchema,
  authLogoutResponseSchema,
  type AdminEnrollStartRequest,
  type AdminEnrollStartResponse,
  type AdminMeResponse,
  type AdminPasswordLoginRequest,
  type AdminPasswordLoginResponse,
  type AdminSession,
  type AdminTotpRequest,
  type AuthLogoutResponse,
} from "@shifoai/schemas";
import { ZodPipe } from "../common/zod.pipe.js";
import { assertAuthCsrf } from "../auth/csrf.js";
import { AdminAuthService } from "./admin-auth.service.js";
import { AdminGuard } from "./admin.guard.js";
import { CurrentAdmin, type AdminContext } from "./current-admin.decorator.js";

@Controller("admin/auth")
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post("login")
  async login(
    @Body(new ZodPipe(adminPasswordLoginRequestSchema)) body: AdminPasswordLoginRequest,
    @Req() req: Request,
  ): Promise<AdminPasswordLoginResponse> {
    return adminPasswordLoginResponseSchema.parse(
      await this.auth.loginPassword(body.email, body.password, req.ip),
    );
  }

  @Post("totp")
  async totp(
    @Body(new ZodPipe(adminTotpRequestSchema)) body: AdminTotpRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AdminSession> {
    const session = await this.auth.verifyTotp(body.challengeToken, body.totpCode);
    this.setRefreshCookie(res, session.refreshToken);
    return adminSessionSchema.parse({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      admin: session.admin,
    });
  }

  @Post("enroll/start")
  async enrollStart(
    @Body(new ZodPipe(adminEnrollStartRequestSchema)) body: AdminEnrollStartRequest,
  ): Promise<AdminEnrollStartResponse> {
    return adminEnrollStartResponseSchema.parse(await this.auth.startEnrollment(body.challengeToken));
  }

  @Post("enroll/confirm")
  async enrollConfirm(
    @Body(new ZodPipe(adminTotpRequestSchema)) body: AdminTotpRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AdminSession> {
    const session = await this.auth.confirmEnrollment(body.challengeToken, body.totpCode);
    this.setRefreshCookie(res, session.refreshToken);
    return adminSessionSchema.parse({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      admin: session.admin,
    });
  }

  @Post("refresh")
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AdminSession> {
    assertAuthCsrf(req);
    const session = await this.auth.refresh(this.readRefreshCookie(req));
    this.setRefreshCookie(res, session.refreshToken);
    return adminSessionSchema.parse({
      accessToken: session.accessToken,
      expiresIn: session.expiresIn,
      admin: session.admin,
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
  @UseGuards(AdminGuard)
  async me(@CurrentAdmin() admin: AdminContext): Promise<AdminMeResponse> {
    return adminMeResponseSchema.parse(await this.auth.me(admin.adminId));
  }

  private readRefreshCookie(req: Request): string | undefined {
    const header = req.headers.cookie;
    if (!header) return undefined;
    return parseCookie(header)[this.auth.refreshCookieOptions().name];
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
