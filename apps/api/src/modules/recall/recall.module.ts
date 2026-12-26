import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { RecallController } from "./recall.controller.js";
import { RecallService } from "./recall.service.js";

@Module({
  imports: [AuthModule],
  controllers: [RecallController],
  providers: [RecallService],
  exports: [RecallService],
})
export class RecallModule {}
