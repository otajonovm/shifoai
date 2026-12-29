import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";
import { Redis } from "ioredis";
import {
  healthLiveResponseSchema,
  healthReadyResponseSchema,
  healthResponseSchema,
  type HealthLiveResponse,
  type HealthReadyResponse,
  type HealthResponse,
} from "@shifoai/schemas";
import type { PrismaClient } from "@shifoai/db";
import { PRISMA } from "../common/prisma.module.js";
import { redisConnectionFromEnv } from "../modules/notifications/doctor-notification.queue.js";

@Controller()
export class HealthController {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  @Get("health")
  health(): HealthResponse {
    return healthResponseSchema.parse({ status: "ok", service: "api" });
  }

  @Get("health/live")
  live(): HealthLiveResponse {
    return healthLiveResponseSchema.parse({ status: "ok" });
  }

  @Get("health/ready")
  async ready(): Promise<HealthReadyResponse> {
    const checks = {
      database: false,
      redis: false,
      telegramConfigured:
        Boolean(process.env["TELEGRAM_BOT_TOKEN"]?.trim()) ||
        Boolean(process.env["TELEGRAM_BUSINESS_BOT_TOKEN"]?.trim()) ||
        Boolean(process.env["DOCTOR_BOT_TOKEN"]?.trim()),
      geminiConfigured: Boolean(process.env["GEMINI_API_KEY"]?.trim()),
    };

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      checks.database = true;
    } catch {
      checks.database = false;
    }

    let redis: Redis | null = null;
    try {
      const conn = redisConnectionFromEnv();
      redis = new Redis({
        host: conn.host,
        port: conn.port,
        password: conn.password,
        maxRetriesPerRequest: 1,
        connectTimeout: 2_000,
        lazyConnect: true,
      });
      await redis.connect();
      const pong = await redis.ping();
      checks.redis = pong === "PONG";
    } catch {
      checks.redis = false;
    } finally {
      if (redis) {
        redis.disconnect();
      }
    }

    const payload = healthReadyResponseSchema.parse({
      status: checks.database && checks.redis ? "ok" : "degraded",
      checks,
    });
    if (payload.status !== "ok") {
      throw new ServiceUnavailableException(payload);
    }
    return payload;
  }
}
