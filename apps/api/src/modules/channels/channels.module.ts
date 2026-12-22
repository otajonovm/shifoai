import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { ChannelsController } from "./channels.controller.js";
import { ChannelsService } from "./channels.service.js";
import { InstagramChannelsController } from "./instagram.controller.js";
import { InstagramChannelService } from "./instagram.service.js";

@Module({
  imports: [AuthModule],
  controllers: [ChannelsController, InstagramChannelsController],
  providers: [ChannelsService, InstagramChannelService],
  exports: [ChannelsService, InstagramChannelService],
})
export class ChannelsModule {}
