import { Controller, Get, UseGuards } from "@nestjs/common";
import { clinicFeaturesResponseSchema, type ClinicFeaturesResponse } from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../auth/current-tenant.decorator.js";
import { TenantGuard } from "../auth/tenant.guard.js";
import { FeaturesService } from "./features.service.js";

@Controller("features")
@UseGuards(TenantGuard)
export class FeaturesController {
  constructor(private readonly features: FeaturesService) {}

  @Get()
  async list(@CurrentTenant() tenant: TenantContext): Promise<ClinicFeaturesResponse> {
    return clinicFeaturesResponseSchema.parse(await this.features.listForClinic(tenant.clinicId));
  }
}
