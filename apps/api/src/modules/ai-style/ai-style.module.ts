import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { FeaturesModule } from "../../features/features.module.js";
import { AiModule } from "../ai/ai.module.js";
import { ChannelsModule } from "../channels/channels.module.js";
import { AiStyleController } from "./ai-style.controller.js";
import { AiStyleService } from "./ai-style.service.js";

@Module({
  imports: [AuthModule, FeaturesModule, AiModule, ChannelsModule],
  controllers: [AiStyleController],
  providers: [AiStyleService],
  exports: [AiStyleService],
})
export class AiStyleModule {}
