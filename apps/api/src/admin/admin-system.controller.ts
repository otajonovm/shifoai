import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import {
  adminRetryJobRequestSchema,
  adminSystemStatusSchema,
  authLogoutResponseSchema,
  type AdminRetryJobRequest,
  type AdminSystemStatus,
} from "@shifoai/schemas";
import { ZodPipe } from "../common/zod.pipe.js";
import { AdminGuard } from "./admin.guard.js";
import { AdminSystemService } from "./admin-system.service.js";

@Controller("admin/system")
@UseGuards(AdminGuard)
export class AdminSystemController {
  constructor(private readonly system: AdminSystemService) {}

  @Get()
  async status(): Promise<AdminSystemStatus> {
    return adminSystemStatusSchema.parse(await this.system.status());
  }

  @Post("retry")
  async retry(
    @Body(new ZodPipe(adminRetryJobRequestSchema)) body: AdminRetryJobRequest,
  ): Promise<{ ok: true }> {
    await this.system.retry(body);
    return authLogoutResponseSchema.parse({ ok: true });
  }
}
