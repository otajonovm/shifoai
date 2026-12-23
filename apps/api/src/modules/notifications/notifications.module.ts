import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { DoctorBotController } from "./doctor-bot.controller.js";
import { DoctorBotService } from "./doctor-bot.service.js";
import { NoopNotificationChannel } from "./notification-channel.js";
import { NotificationsController } from "./notifications.controller.js";
import { NotificationsService } from "./notifications.service.js";

@Module({
  imports: [AuthModule],
  controllers: [NotificationsController, DoctorBotController],
  providers: [
    NotificationsService,
    DoctorBotService,
    {
      provide: NoopNotificationChannel,
      useClass: NoopNotificationChannel,
    },
  ],
  exports: [NotificationsService, DoctorBotService, NoopNotificationChannel],
})
export class NotificationsModule {}
