import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller.js";
import { AiModule } from "./modules/ai/ai.module.js";
import { AppointmentsModule } from "./modules/appointments/appointments.module.js";
import { ChannelsModule } from "./modules/channels/channels.module.js";
import { DraftsModule } from "./modules/drafts/drafts.module.js";
import { NotificationsModule } from "./modules/notifications/notifications.module.js";
import { PatientsModule } from "./modules/patients/patients.module.js";
import { WebhooksController } from "./webhooks/webhooks.controller.js";

@Module({
  imports: [
    PatientsModule,
    AppointmentsModule,
    DraftsModule,
    ChannelsModule,
    AiModule,
    NotificationsModule,
  ],
  controllers: [HealthController, WebhooksController],
})
export class AppModule {}
