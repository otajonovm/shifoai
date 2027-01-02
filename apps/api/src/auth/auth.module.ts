import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { JwtService } from "./jwt.service.js";
import { LoginLockoutService } from "./login-lockout.service.js";
import { PasswordService } from "./password.service.js";
import { TenantGuard } from "./tenant.guard.js";

@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordService,
    JwtService,
    LoginLockoutService,
    TenantGuard,
  ],
  exports: [JwtService, TenantGuard, PasswordService, LoginLockoutService],
})
export class AuthModule {}
