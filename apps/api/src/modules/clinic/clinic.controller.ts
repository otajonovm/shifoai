import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import {
  clinicSettingsSchema,
  clinicSettingsUpdateSchema,
  serviceCreateSchema,
  serviceSchema,
  serviceUpdateSchema,
  workingHoursListSchema,
  workingHoursUpdateSchema,
  type ClinicSettings,
  type ClinicSettingsUpdate,
  type Service,
  type ServiceCreate,
  type ServiceUpdate,
  type WorkingHoursList,
  type WorkingHoursUpdate,
} from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { ClinicService } from "./clinic.service.js";

@Controller("clinic")
@UseGuards(TenantGuard)
export class ClinicController {
  constructor(private readonly clinic: ClinicService) {}

  @Get("settings")
  async getSettings(@CurrentTenant() tenant: TenantContext): Promise<ClinicSettings> {
    return clinicSettingsSchema.parse(await this.clinic.getSettings(tenant.clinicId));
  }

  @Patch("settings")
  async updateSettings(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(clinicSettingsUpdateSchema)) body: ClinicSettingsUpdate,
  ): Promise<ClinicSettings> {
    return clinicSettingsSchema.parse(
      await this.clinic.updateSettings(tenant.clinicId, tenant.userId, body),
    );
  }

  @Get("services")
  async listServices(@CurrentTenant() tenant: TenantContext): Promise<Service[]> {
    const rows = await this.clinic.listServices(tenant.clinicId);
    return serviceSchema.array().parse(rows);
  }

  @Post("services")
  async createService(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(serviceCreateSchema)) body: ServiceCreate,
  ): Promise<Service> {
    return serviceSchema.parse(
      await this.clinic.createService(tenant.clinicId, tenant.userId, body),
    );
  }

  @Patch("services/:id")
  async updateService(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(serviceUpdateSchema)) body: ServiceUpdate,
  ): Promise<Service> {
    return serviceSchema.parse(
      await this.clinic.updateService(tenant.clinicId, tenant.userId, id, body),
    );
  }

  @Delete("services/:id")
  async deleteService(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
  ): Promise<{ ok: true }> {
    return this.clinic.deleteService(tenant.clinicId, tenant.userId, id);
  }

  @Get("working-hours")
  async getWorkingHours(
    @CurrentTenant() tenant: TenantContext,
  ): Promise<WorkingHoursList> {
    return workingHoursListSchema.parse(
      await this.clinic.getWorkingHours(tenant.clinicId),
    );
  }

  @Put("working-hours")
  async updateWorkingHours(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(workingHoursUpdateSchema)) body: WorkingHoursUpdate,
  ): Promise<WorkingHoursList> {
    return workingHoursListSchema.parse(
      await this.clinic.updateWorkingHours(tenant.clinicId, tenant.userId, body),
    );
  }
}
