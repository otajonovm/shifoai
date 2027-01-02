import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { FeaturesModule } from "../../features/features.module.js";
import { PublicSmartCalendarController, SmartCalendarController } from "./smart-calendar.controller.js";
import { SmartCalendarService } from "./smart-calendar.service.js";

@Module({
  imports: [AuthModule, FeaturesModule],
  controllers: [SmartCalendarController, PublicSmartCalendarController],
  providers: [SmartCalendarService],
  exports: [SmartCalendarService],
})
export class SmartCalendarModule {}
