import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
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
  const app = await NestFactory.create(AppModule);
  const origin = process.env["WEB_ORIGIN"];
  app.enableCors({
    origin: origin && origin.length > 0 ? origin : "http://localhost:3000",
    credentials: true,
  });
  app.enableShutdownHooks();
  await app.listen(apiPort(), "0.0.0.0");
}

await bootstrap();
