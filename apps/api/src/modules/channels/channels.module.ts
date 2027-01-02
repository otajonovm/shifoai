import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { FeaturesModule } from "../../features/features.module.js";
import { ChannelsController } from "./channels.controller.js";
import { ChannelsService } from "./channels.service.js";
import { InstagramChannelsController } from "./instagram.controller.js";
import { InstagramChannelService } from "./instagram.service.js";

@Module({
  imports: [AuthModule, FeaturesModule],
  controllers: [ChannelsController, InstagramChannelsController],
  providers: [ChannelsService, InstagramChannelService],
  exports: [ChannelsService, InstagramChannelService],
})
export class ChannelsModule {}
