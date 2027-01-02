import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { JwtService } from "./jwt.service.js";
import { LoginLockoutService } from "./login-lockout.service.js";
import { OauthStore } from "./oauth-store.js";
import { PasswordService } from "./password.service.js";
import { SocialAuthController } from "./social-auth.controller.js";
import { SocialAuthService } from "./social-auth.service.js";
import { TenantGuard } from "./tenant.guard.js";

@Module({
  controllers: [AuthController, SocialAuthController],
  providers: [
    AuthService,
    SocialAuthService,
    OauthStore,
    PasswordService,
    JwtService,
    LoginLockoutService,
    TenantGuard,
  ],
  exports: [JwtService, TenantGuard, PasswordService, LoginLockoutService],
})
export class AuthModule {}
