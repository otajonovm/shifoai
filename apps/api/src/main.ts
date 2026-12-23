import "reflect-metadata";
import { RequestMethod } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";

function apiPort(): number {
  const raw = process.env["API_PORT"];
  if (raw === undefined || raw === "") {
    return 4000;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Invalid API port");
  }
  return port;
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  app.useBodyParser("json", { limit: "6mb" });
  app.useBodyParser("urlencoded", { extended: true, limit: "6mb" });
  const origin = process.env["WEB_ORIGIN"];
  const allowedOrigins = new Set(
    [origin, "http://localhost:3000", "http://127.0.0.1:3000"].filter(
      (value): value is string => Boolean(value && value.length > 0),
    ),
  );
  app.setGlobalPrefix("api/v1", {
    exclude: [
      { path: "health", method: RequestMethod.GET },
      { path: "health/live", method: RequestMethod.GET },
      { path: "health/ready", method: RequestMethod.GET },
      { path: "webhooks/:channel", method: RequestMethod.POST },
      { path: "webhooks/telegram", method: RequestMethod.POST },
      { path: "webhooks/telegram/:clinicSlug", method: RequestMethod.POST },
      { path: "webhooks/doctor-telegram", method: RequestMethod.POST },
      { path: "webhooks/instagram", method: RequestMethod.GET },
      { path: "webhooks/instagram", method: RequestMethod.POST },
    ],
  });
  app.enableCors({
    origin: (
      requestOrigin: string | undefined,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => {
      if (!requestOrigin || allowedOrigins.has(requestOrigin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
  });
  app.enableShutdownHooks();
  await app.listen(apiPort(), "0.0.0.0");
}

await bootstrap();
