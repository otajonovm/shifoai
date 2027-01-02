import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Inject,
  Logger,
  Optional,
  Req,
  Res,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  sanitizeInstagramLogMessage,
  summarizeInstagramWebhook,
  verifyInstagramWebhookChallenge,
  verifyInstagramWebhookSignature,
} from "@shifoai/channels";
import {
  doctorBotWebhookAckSchema,
  webhookAckSchema,
  type DoctorBotWebhookAck,
  type WebhookAck,
} from "@shifoai/schemas";
import type { Request, Response } from "express";
import { ConversationsService } from "../modules/conversations/conversations.service.js";
import { DoctorBotService } from "../modules/doctor-bot/doctor-bot.service.js";
import { readMetaAppConfig } from "../modules/channels/instagram-state.js";
import { SystemEventsService } from "../admin/system-events.service.js";

type RawBodyRequest = Request & { rawBody?: Buffer };

@Controller("webhooks")
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    @Inject(ConversationsService) private readonly conversations: ConversationsService,
    @Inject(DoctorBotService) private readonly doctorBot: DoctorBotService,
    @Optional() @Inject(SystemEventsService) private readonly systemEvents?: SystemEventsService,
  ) {}

  @Post("telegram")
  @HttpCode(200)
  async telegram(
    @Headers("x-telegram-bot-api-secret-token") secret: string | undefined,
    @Body() body: unknown,
  ): Promise<WebhookAck> {
    if (!this.conversations.verifyTelegramSecret(secret)) {
      throw new UnauthorizedException("Invalid Telegram webhook secret");
    }
    try {
      await this.conversations.handleTelegramWebhook(body);
      await this.systemEvents?.record({
        source: "telegram_webhook",
        status: "success",
        summary: "accepted",
      });
    } catch (error) {
      await this.systemEvents?.record({
        source: "telegram_webhook",
        status: "error",
        summary: error instanceof Error ? error.message : "handler_failed",
        retryable: true,
      });
      throw error;
    }
    return webhookAckSchema.parse({ accepted: true });
  }

  @Post("telegram/:clinicSlug")
  @HttpCode(200)
  async telegramForClinic(
    @Param("clinicSlug") clinicSlug: string,
    @Headers("x-telegram-bot-api-secret-token") secret: string | undefined,
    @Body() body: unknown,
  ): Promise<WebhookAck> {
    if (!this.conversations.verifyTelegramSecret(secret)) {
      throw new UnauthorizedException("Invalid Telegram webhook secret");
    }
    try {
      await this.conversations.handleTelegramWebhook(body, clinicSlug);
      await this.systemEvents?.record({
        source: "telegram_webhook",
        status: "success",
        summary: "accepted",
      });
    } catch (error) {
      await this.systemEvents?.record({
        source: "telegram_webhook",
        status: "error",
        summary: error instanceof Error ? error.message : "handler_failed",
        retryable: true,
      });
      throw error;
    }
    return webhookAckSchema.parse({ accepted: true });
  }

  @Post("doctor-telegram")
  @HttpCode(200)
  async doctorTelegram(
    @Headers("x-telegram-bot-api-secret-token") secret: string | undefined,
    @Body() body: unknown,
  ): Promise<DoctorBotWebhookAck> {
    if (!this.doctorBot.verifyWebhookSecret(secret)) {
      throw new UnauthorizedException("Invalid Telegram webhook secret");
    }
    return doctorBotWebhookAckSchema.parse(await this.doctorBot.acceptWebhook(body));
  }

  @Get("instagram")
  instagramChallenge(
    @Query("hub.mode") mode: string | undefined,
    @Query("hub.verify_token") verifyToken: string | undefined,
    @Query("hub.challenge") challenge: string | undefined,
    @Res() res: Response,
  ): void {
    const expected = readMetaAppConfig().verifyToken;
    const accepted = verifyInstagramWebhookChallenge({
      mode,
      verifyToken,
      challenge,
      expectedToken: expected,
    });
    if (!accepted) {
      res.status(403).send("Forbidden");
      return;
    }
    res.status(200).type("text/plain").send(accepted);
  }

  @Post("instagram")
  @HttpCode(200)
  async instagram(
    @Headers("x-hub-signature-256") signature: string | undefined,
    @Req() req: RawBodyRequest,
    @Body() body: unknown,
    @Res() res: Response,
  ): Promise<void> {
    const secret = readMetaAppConfig().appSecret;
    const raw = req.rawBody ?? Buffer.from(JSON.stringify(body ?? {}));
    if (!verifyInstagramWebhookSignature(raw, signature, secret)) {
      res.status(401).type("text/plain").send("Unauthorized");
      return;
    }
    this.logger.log(JSON.stringify(summarizeInstagramWebhook(body)));
    res.status(200).type("text/plain").send("EVENT_RECEIVED");
    void this.conversations.handleInstagramWebhook(body).catch((error: unknown) => {
      this.logger.error(
        JSON.stringify({
          event: "instagram_webhook_handler_failed",
          errorMessage: sanitizeInstagramLogMessage(error),
        }),
      );
    });
  }

  @Post(":channel")
  accept(@Param("channel") _channel: string): never {
    throw new NotFoundException("Unknown webhook channel");
  }
}
