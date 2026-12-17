import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { NoopNotificationChannel } from "./notification-channel.js";
import { NotificationsController } from "./notifications.controller.js";
import { NotificationsService } from "./notifications.service.js";

@Module({
  imports: [AuthModule],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    {
      provide: NoopNotificationChannel,
      useClass: NoopNotificationChannel,
    },
  ],
  exports: [NotificationsService, NoopNotificationChannel],
})
export class NotificationsModule {}
