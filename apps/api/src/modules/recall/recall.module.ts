import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { FeaturesModule } from "../../features/features.module.js";
import { RecallController } from "./recall.controller.js";
import { RecallService } from "./recall.service.js";

@Module({
  imports: [AuthModule, FeaturesModule],
  controllers: [RecallController],
  providers: [RecallService],
  exports: [RecallService],
})
export class RecallModule {}
