import { Controller, Delete, Get, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import {
  doctorBotLinkStatusSchema,
  type DoctorBotLinkStatus,
} from "@shifoai/schemas";
import { assertAuthCsrf } from "../../auth/csrf.js";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { DoctorBotService } from "./doctor-bot.service.js";

@Controller("notifications/doctor-bot")
@UseGuards(TenantGuard)
export class DoctorBotController {
  constructor(private readonly doctorBot: DoctorBotService) {}

  @Get("status")
  async status(@CurrentTenant() tenant: TenantContext): Promise<DoctorBotLinkStatus> {
    return doctorBotLinkStatusSchema.parse(await this.doctorBot.getStatus(tenant.clinicId));
  }

  @Post("link-token")
  async linkToken(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<DoctorBotLinkStatus> {
    assertAuthCsrf(req);
    return doctorBotLinkStatusSchema.parse(
      await this.doctorBot.issueLinkToken(tenant.clinicId, tenant.userId),
    );
  }

  @Delete()
  async unlink(
    @CurrentTenant() tenant: TenantContext,
    @Req() req: Request,
  ): Promise<DoctorBotLinkStatus> {
    assertAuthCsrf(req);
    return doctorBotLinkStatusSchema.parse(
      await this.doctorBot.unlink(tenant.clinicId, tenant.userId),
    );
  }
}
