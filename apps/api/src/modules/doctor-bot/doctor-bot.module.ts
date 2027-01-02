import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { FeaturesModule } from "../../features/features.module.js";
import { DoctorBotController } from "./doctor-bot.controller.js";
import { DoctorBotService } from "./doctor-bot.service.js";

@Module({
  imports: [AuthModule, FeaturesModule],
  controllers: [DoctorBotController],
  providers: [DoctorBotService],
  exports: [DoctorBotService],
})
export class DoctorBotModule {}
