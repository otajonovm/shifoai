import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { FeaturesModule } from "../features/features.module.js";
import { AdminAuthController } from "./admin-auth.controller.js";
import { AdminAuthService } from "./admin-auth.service.js";
import { AdminClinicsController } from "./admin-clinics.controller.js";
import { AdminClinicsService } from "./admin-clinics.service.js";
import { AdminGuard } from "./admin.guard.js";
import { AdminSystemController } from "./admin-system.controller.js";
import { AdminSystemService } from "./admin-system.service.js";
import { SystemEventsService } from "./system-events.service.js";
import { LoginLockoutService } from "../auth/login-lockout.service.js";
import { PasswordService } from "../auth/password.service.js";

@Module({
  imports: [AuthModule, FeaturesModule],
  controllers: [AdminAuthController, AdminClinicsController, AdminSystemController],
  providers: [
    AdminAuthService,
    AdminClinicsService,
    AdminSystemService,
    SystemEventsService,
    AdminGuard,
    LoginLockoutService,
    PasswordService,
  ],
  exports: [SystemEventsService],
})
export class AdminModule {}
