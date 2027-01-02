import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import {
  adminClinicDetailSchema,
  adminClinicListQuerySchema,
  adminClinicListResponseSchema,
  adminClinicUpdateRequestSchema,
  adminCreateClinicRequestSchema,
  adminCreateClinicResponseSchema,
  adminFeatureResetSchema,
  adminFeatureUpdateSchema,
  adminSupportRequestSchema,
  adminSupportResponseSchema,
  type AdminClinicDetail,
  type AdminClinicListQuery,
  type AdminClinicListResponse,
  type AdminClinicUpdateRequest,
  type AdminCreateClinicRequest,
  type AdminCreateClinicResponse,
  type AdminFeatureReset,
  type AdminFeatureUpdate,
  type AdminSupportRequest,
  type AdminSupportResponse,
} from "@shifoai/schemas";
import { ZodPipe } from "../common/zod.pipe.js";
import { AdminClinicsService } from "./admin-clinics.service.js";
import { AdminGuard } from "./admin.guard.js";
import { CurrentAdmin, type AdminContext } from "./current-admin.decorator.js";

@Controller("admin/clinics")
@UseGuards(AdminGuard)
export class AdminClinicsController {
  constructor(private readonly clinics: AdminClinicsService) {}

  @Get()
  async list(
    @Query(new ZodPipe(adminClinicListQuerySchema)) query: AdminClinicListQuery,
  ): Promise<AdminClinicListResponse> {
    return adminClinicListResponseSchema.parse(await this.clinics.list(query));
  }

  @Post()
  async create(
    @CurrentAdmin() admin: AdminContext,
    @Body(new ZodPipe(adminCreateClinicRequestSchema)) body: AdminCreateClinicRequest,
  ): Promise<AdminCreateClinicResponse> {
    return adminCreateClinicResponseSchema.parse(await this.clinics.create(admin.adminId, body));
  }

  @Get(":id")
  async get(@Param("id") id: string): Promise<AdminClinicDetail> {
    return adminClinicDetailSchema.parse(await this.clinics.get(id));
  }

  @Patch(":id")
  async update(
    @CurrentAdmin() admin: AdminContext,
    @Param("id") id: string,
    @Body(new ZodPipe(adminClinicUpdateRequestSchema)) body: AdminClinicUpdateRequest,
  ): Promise<AdminClinicDetail> {
    return adminClinicDetailSchema.parse(await this.clinics.update(admin.adminId, id, body));
  }

  @Post(":id/features")
  async setFeature(
    @CurrentAdmin() admin: AdminContext,
    @Param("id") id: string,
    @Body(new ZodPipe(adminFeatureUpdateSchema)) body: AdminFeatureUpdate,
  ): Promise<AdminClinicDetail> {
    return adminClinicDetailSchema.parse(
      await this.clinics.setFeature(admin.adminId, id, body.key, body.enabled),
    );
  }

  @Post(":id/features/reset")
  async resetFeature(
    @CurrentAdmin() admin: AdminContext,
    @Param("id") id: string,
    @Body(new ZodPipe(adminFeatureResetSchema)) body: AdminFeatureReset,
  ): Promise<AdminClinicDetail> {
    return adminClinicDetailSchema.parse(await this.clinics.resetFeature(admin.adminId, id, body.key));
  }

  @Post(":id/support")
  async support(
    @CurrentAdmin() admin: AdminContext,
    @Param("id") id: string,
    @Body(new ZodPipe(adminSupportRequestSchema)) body: AdminSupportRequest,
  ): Promise<AdminSupportResponse> {
    return adminSupportResponseSchema.parse(await this.clinics.support(admin.adminId, id, body));
  }
}
