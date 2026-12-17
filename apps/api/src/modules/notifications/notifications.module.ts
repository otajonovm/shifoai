import { Module } from "@nestjs/common";
import { NoopNotificationChannel } from "./notification-channel.js";

@Module({
  providers: [
    {
      provide: NoopNotificationChannel,
      useClass: NoopNotificationChannel,
    },
  ],
  exports: [NoopNotificationChannel],
})
export class NotificationsModule {}
