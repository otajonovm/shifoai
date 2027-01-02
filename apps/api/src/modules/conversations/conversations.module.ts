import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { FeaturesModule } from "../../features/features.module.js";
import { AiModule } from "../ai/ai.module.js";
import { AiStyleModule } from "../ai-style/ai-style.module.js";
import { AppointmentsModule } from "../appointments/appointments.module.js";
import { ChannelsModule } from "../channels/channels.module.js";
import { NotificationsModule } from "../notifications/notifications.module.js";
import { ConversationsController } from "./conversations.controller.js";
import { ConversationsService } from "./conversations.service.js";
import { InstagramPollService } from "./instagram-poll.service.js";

@Module({
  imports: [
    AuthModule,
    FeaturesModule,
    AiModule,
    AiStyleModule,
    AppointmentsModule,
    ChannelsModule,
    NotificationsModule,
  ],
  controllers: [ConversationsController],
  providers: [ConversationsService, InstagramPollService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
