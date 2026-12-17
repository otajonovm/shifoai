import { Controller, Get } from "@nestjs/common";
import { healthResponseSchema, type HealthResponse } from "@shifoai/schemas";

@Controller()
export class HealthController {
  @Get("health")
  health(): HealthResponse {
    return healthResponseSchema.parse({ status: "ok", service: "api" });
  }
}
