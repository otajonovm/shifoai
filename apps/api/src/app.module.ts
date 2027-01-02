import { Module } from "@nestjs/common";
import { AdminModule } from "./admin/admin.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { PrismaModule } from "./common/prisma.module.js";
import { HealthController } from "./health/health.controller.js";
import { AiModule } from "./modules/ai/ai.module.js";
import { AiStyleModule } from "./modules/ai-style/ai-style.module.js";
import { AppointmentsModule } from "./modules/appointments/appointments.module.js";
import { ChannelsModule } from "./modules/channels/channels.module.js";
import { ClinicModule } from "./modules/clinic/clinic.module.js";
import { ConversationsModule } from "./modules/conversations/conversations.module.js";
import { FeaturesModule } from "./features/features.module.js";
import { DraftsModule } from "./modules/drafts/drafts.module.js";
import { DoctorBotModule } from "./modules/doctor-bot/doctor-bot.module.js";
import { NotificationsModule } from "./modules/notifications/notifications.module.js";
import { PatientsModule } from "./modules/patients/patients.module.js";
import { ReportsModule } from "./modules/reports/reports.module.js";
import { RecallModule } from "./modules/recall/recall.module.js";
import { SmartCalendarModule } from "./modules/smart-calendar/smart-calendar.module.js";
import { WebhooksController } from "./webhooks/webhooks.controller.js";

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    AdminModule,
    FeaturesModule,
    ClinicModule,
    PatientsModule,
    AppointmentsModule,
    ReportsModule,
    ConversationsModule,
    DraftsModule,
    ChannelsModule,
    AiModule,
    AiStyleModule,
    NotificationsModule,
    DoctorBotModule,
    RecallModule,
    SmartCalendarModule,
  ],
  controllers: [HealthController, WebhooksController],
})
export class AppModule {}
