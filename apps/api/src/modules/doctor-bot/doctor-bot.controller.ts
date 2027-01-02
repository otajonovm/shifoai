import { Controller, Delete, Get, Post, UseGuards } from "@nestjs/common";
import {
  doctorBotLinkTokenResponseSchema,
  doctorBotStatusSchema,
  doctorBotUnlinkResponseSchema,
  notificationTestResponseSchema,
  type DoctorBotLinkTokenResponse,
  type DoctorBotStatus,
  type DoctorBotUnlinkResponse,
  type NotificationTestResponse,
} from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { FeatureGuard } from "../../features/feature.guard.js";
import { RequireFeature } from "../../features/require-feature.decorator.js";
import { DoctorBotService } from "./doctor-bot.service.js";

@Controller("notifications/doctor-bot")
@UseGuards(TenantGuard, FeatureGuard)
@RequireFeature("doctor_bot")
export class DoctorBotController {
  constructor(private readonly doctorBot: DoctorBotService) {}

  @Get("status")
  async status(@CurrentTenant() tenant: TenantContext): Promise<DoctorBotStatus> {
    return doctorBotStatusSchema.parse(await this.doctorBot.getStatus(tenant.clinicId, tenant.userId));
  }

  @Post("link-token")
  async linkToken(@CurrentTenant() tenant: TenantContext): Promise<DoctorBotLinkTokenResponse> {
    return doctorBotLinkTokenResponseSchema.parse(
      await this.doctorBot.issueLinkToken(tenant.clinicId, tenant.userId),
    );
  }

  @Post("test")
  async test(@CurrentTenant() tenant: TenantContext): Promise<NotificationTestResponse> {
    return notificationTestResponseSchema.parse(
      await this.doctorBot.sendTest(tenant.clinicId, tenant.userId),
    );
  }

  @Delete()
  async unlink(@CurrentTenant() tenant: TenantContext): Promise<DoctorBotUnlinkResponse> {
    return doctorBotUnlinkResponseSchema.parse(
      await this.doctorBot.unlink(tenant.clinicId, tenant.userId),
    );
  }
}
