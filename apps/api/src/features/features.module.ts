import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { FeatureGuard } from "./feature.guard.js";
import { FeaturesController } from "./features.controller.js";
import { FeaturesService } from "./features.service.js";

@Module({
  imports: [AuthModule],
  controllers: [FeaturesController],
  providers: [FeaturesService, FeatureGuard],
  exports: [FeaturesService, FeatureGuard],
})
export class FeaturesModule {}
