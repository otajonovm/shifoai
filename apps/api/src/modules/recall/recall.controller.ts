import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import {
  recallPreferenceListSchema,
  recallPreferencesSchema,
  recallRuleSchema,
  recallRuleUpdateSchema,
  recallStatsSchema,
  recallTaskActionSchema,
  recallTaskCreateSchema,
  recallTaskSchema,
  type RecallPreferences,
  type RecallRule,
  type RecallRuleUpdate,
  type RecallStats,
  type RecallTask,
  type RecallTaskAction,
  type RecallTaskCreate,
} from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { FeatureGuard } from "../../features/feature.guard.js";
import { RequireFeature } from "../../features/require-feature.decorator.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { RecallService } from "./recall.service.js";

@Controller("recall")
@UseGuards(TenantGuard, FeatureGuard)
@RequireFeature("recall")
export class RecallController {
  constructor(private readonly recall: RecallService) {}

  @Get("tasks")
  async list(@CurrentTenant() tenant: TenantContext): Promise<{ items: RecallTask[] }> {
    return { items: (await this.recall.listTasks(tenant.clinicId)).map((item) => recallTaskSchema.parse(item)) };
  }

  @Post("tasks")
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(recallTaskCreateSchema)) body: RecallTaskCreate,
  ): Promise<RecallTask> {
    return recallTaskSchema.parse(await this.recall.createTask(tenant.clinicId, body));
  }

  @Post("generate")
  async generate(@CurrentTenant() tenant: TenantContext): Promise<{ created: number }> {
    return this.recall.generateTasks(tenant.clinicId);
  }

  @Post("tasks/:id/send")
  async send(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
  ): Promise<{ status: "sent" | "failed" | "skipped"; message: string }> {
    return this.recall.sendTask(tenant.clinicId, id);
  }

  @Post("tasks/:id/preview")
  async preview(@CurrentTenant() tenant: TenantContext, @Param("id") id: string): Promise<{ message: string }> {
    return this.recall.previewMessage(tenant.clinicId, id);
  }

  @Patch("tasks/:id")
  async update(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(recallTaskActionSchema)) body: RecallTaskAction,
  ): Promise<RecallTask> {
    return recallTaskSchema.parse(await this.recall.updateTask(tenant.clinicId, id, body));
  }

  @Get("rules")
  async rules(@CurrentTenant() tenant: TenantContext): Promise<{ items: RecallRule[] }> {
    return { items: (await this.recall.listRules(tenant.clinicId)).map((item) => recallRuleSchema.parse(item)) };
  }

  @Patch("rules/:reason")
  async updateRule(
    @CurrentTenant() tenant: TenantContext,
    @Param("reason") reason: string,
    @Body(new ZodPipe(recallRuleUpdateSchema)) body: RecallRuleUpdate,
  ): Promise<RecallRule> {
    return recallRuleSchema.parse(await this.recall.updateRule(tenant.clinicId, reason, body));
  }

  @Get("stats")
  async stats(@CurrentTenant() tenant: TenantContext): Promise<RecallStats> {
    return recallStatsSchema.parse(await this.recall.stats(tenant.clinicId));
  }

  @Get("preferences")
  async listPreferences(@CurrentTenant() tenant: TenantContext): Promise<{
    items: Array<RecallPreferences & { patientId: string; patientName: string }>;
  }> {
    return recallPreferenceListSchema.parse({ items: await this.recall.listPreferences(tenant.clinicId) });
  }

  @Patch("patients/:patientId/preferences")
  async preferences(
    @CurrentTenant() tenant: TenantContext,
    @Param("patientId") patientId: string,
    @Body(new ZodPipe(recallPreferencesSchema)) body: RecallPreferences,
  ): Promise<RecallPreferences> {
    return recallPreferencesSchema.parse(await this.recall.updatePreferences(tenant.clinicId, patientId, body));
  }
}
