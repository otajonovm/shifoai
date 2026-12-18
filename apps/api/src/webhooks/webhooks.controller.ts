import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
  UnauthorizedException,
} from "@nestjs/common";
import { webhookAckSchema, type WebhookAck } from "@shifoai/schemas";
import { ConversationsService } from "../modules/conversations/conversations.service.js";

@Controller("webhooks")
export class WebhooksController {
  constructor(private readonly conversations: ConversationsService) {}

  @Post("telegram")
  @HttpCode(200)
  async telegram(
    @Headers("x-telegram-bot-api-secret-token") secret: string | undefined,
    @Body() body: unknown,
  ): Promise<WebhookAck> {
    if (!this.conversations.verifyTelegramSecret(secret)) {
      throw new UnauthorizedException("Invalid Telegram webhook secret");
    }
    await this.conversations.handleTelegramWebhook(body);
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
    await this.conversations.handleTelegramWebhook(body, clinicSlug);
    return webhookAckSchema.parse({ accepted: true });
  }

  @Post(":channel")
  accept(@Param("channel") channel: string): WebhookAck {
    if (channel === "telegram") {
      return webhookAckSchema.parse({ accepted: true });
    }
    return webhookAckSchema.parse({ accepted: true });
  }
}
