import { Body, Controller, Get, Patch, Post, UseGuards } from "@nestjs/common";
import {
  aiUsageSummarySchema,
  notificationSettingsSchema,
  notificationSettingsUpdateSchema,
  notificationTestResponseSchema,
  type AiUsageSummary,
  type NotificationSettings,
  type NotificationSettingsUpdate,
  type NotificationTestResponse,
} from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { NotificationsService } from "./notifications.service.js";

@Controller("settings")
@UseGuards(TenantGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get("notifications")
  async getNotifications(
    @CurrentTenant() tenant: TenantContext,
  ): Promise<NotificationSettings> {
    return notificationSettingsSchema.parse(await this.notifications.getSettings(tenant.clinicId));
  }

  @Patch("notifications")
  async patchNotifications(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(notificationSettingsUpdateSchema)) body: NotificationSettingsUpdate,
  ): Promise<NotificationSettings> {
    return notificationSettingsSchema.parse(
      await this.notifications.updateSettings(tenant.clinicId, tenant.userId, body),
    );
  }

  @Post("notifications/test")
  async testNotification(
    @CurrentTenant() tenant: TenantContext,
  ): Promise<NotificationTestResponse> {
    return notificationTestResponseSchema.parse(await this.notifications.sendTest(tenant.clinicId));
  }

  @Get("ai-usage")
  async aiUsage(@CurrentTenant() tenant: TenantContext): Promise<AiUsageSummary> {
    return aiUsageSummarySchema.parse(await this.notifications.getAiUsage(tenant.clinicId));
  }
}
