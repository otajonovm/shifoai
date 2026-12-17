import { Body, Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import {
  conversationDetailSchema,
  conversationListQuerySchema,
  conversationListResponseSchema,
  conversationSchema,
  messageItemSchema,
  sendDoctorReplySchema,
  simulateInboundMessageSchema,
  toggleHandoffSchema,
  type Conversation,
  type ConversationDetail,
  type ConversationListResponse,
  type MessageItem,
  type SendDoctorReply,
  type SimulateInboundMessage,
  type ToggleHandoff,
} from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { ConversationsService } from "./conversations.service.js";

@Controller("conversations")
@UseGuards(TenantGuard)
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: Record<string, string | undefined>,
  ): Promise<ConversationListResponse> {
    const parsed = conversationListQuerySchema.parse({
      status: query.status ?? "ALL",
      q: query.q ?? "",
    });
    return conversationListResponseSchema.parse(
      await this.conversations.list(tenant.clinicId, parsed),
    );
  }

  @Post("simulate")
  async simulate(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(simulateInboundMessageSchema)) body: SimulateInboundMessage,
  ): Promise<ConversationDetail> {
    return conversationDetailSchema.parse(
      await this.conversations.simulate(tenant.clinicId, body, tenant.userId),
    );
  }

  @Get(":id")
  async getById(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
  ): Promise<ConversationDetail> {
    return conversationDetailSchema.parse(await this.conversations.getById(tenant.clinicId, id));
  }

  @Post(":id/messages")
  async reply(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(sendDoctorReplySchema)) body: SendDoctorReply,
  ): Promise<MessageItem> {
    return messageItemSchema.parse(
      await this.conversations.reply(tenant.clinicId, id, body, tenant.userId),
    );
  }

  @Post(":id/handoff")
  async handoff(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(toggleHandoffSchema)) body: ToggleHandoff,
  ): Promise<Conversation> {
    return conversationSchema.parse(
      await this.conversations.handoff(tenant.clinicId, id, body, tenant.userId),
    );
  }
}
