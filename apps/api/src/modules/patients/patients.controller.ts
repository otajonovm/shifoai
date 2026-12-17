import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import {
  patientCreateSchema,
  patientDetailSchema,
  patientListQuerySchema,
  patientListResponseSchema,
  patientMergeSchema,
  patientNoteCreateSchema,
  patientNoteSchema,
  patientSchema,
  patientUpdateSchema,
  type Patient,
  type PatientCreate,
  type PatientDetail,
  type PatientListResponse,
  type PatientMerge,
  type PatientNote,
  type PatientNoteCreate,
  type PatientUpdate,
} from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { PatientsService } from "./patients.service.js";

@Controller("patients")
@UseGuards(TenantGuard)
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Get()
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: Record<string, string | undefined>,
  ): Promise<PatientListResponse> {
    const parsed = patientListQuerySchema.parse(query);
    return patientListResponseSchema.parse(
      await this.patients.list(tenant.clinicId, parsed),
    );
  }

  @Get(":id")
  async getById(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
  ): Promise<PatientDetail> {
    return patientDetailSchema.parse(await this.patients.getById(tenant.clinicId, id));
  }

  @Post()
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(patientCreateSchema)) body: PatientCreate,
  ): Promise<Patient> {
    return patientSchema.parse(
      await this.patients.create(tenant.clinicId, tenant.userId, body),
    );
  }

  @Patch(":id")
  async update(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(patientUpdateSchema)) body: PatientUpdate,
  ): Promise<Patient> {
    return patientSchema.parse(
      await this.patients.update(tenant.clinicId, tenant.userId, id, body),
    );
  }

  @Post(":id/merge")
  async merge(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(patientMergeSchema)) body: PatientMerge,
  ): Promise<Patient> {
    return patientSchema.parse(
      await this.patients.merge(tenant.clinicId, tenant.userId, id, body.targetPatientId),
    );
  }

  @Post(":id/notes")
  async addNote(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(patientNoteCreateSchema)) body: PatientNoteCreate,
  ): Promise<PatientNote> {
    return patientNoteSchema.parse(
      await this.patients.addNote(tenant.clinicId, tenant.userId, id, body.body),
    );
  }

  @Delete(":id/notes/:noteId")
  async deleteNote(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Param("noteId") noteId: string,
  ): Promise<{ ok: true }> {
    return this.patients.deleteNote(tenant.clinicId, tenant.userId, id, noteId);
  }
}
