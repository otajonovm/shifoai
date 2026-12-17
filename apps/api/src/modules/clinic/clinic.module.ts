import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module.js";
import { ClinicController } from "./clinic.controller.js";
import { ClinicService } from "./clinic.service.js";

@Module({
  imports: [AuthModule],
  controllers: [ClinicController],
  providers: [ClinicService],
})
export class ClinicModule {}
