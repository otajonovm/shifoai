import { Controller, Post } from "@nestjs/common";
import { webhookAckSchema, type WebhookAck } from "@shifoai/schemas";

@Controller("webhooks")
export class WebhooksController {
  @Post(":channel")
  accept(): WebhookAck {
    return webhookAckSchema.parse({ accepted: true });
  }
}
