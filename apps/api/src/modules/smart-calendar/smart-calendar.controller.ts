import { BadRequestException, Body, Controller, Get, HttpException, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import {
  slotOfferAcceptSchema,
  publicSlotOfferAcceptSchema,
  publicSlotOfferDeclineSchema,
  slotOfferCreateSchema,
  slotOfferSchema,
  smartCalendarStatsSchema,
  waitlistCreateSchema,
  waitlistEntrySchema,
  waitlistStatusUpdateSchema,
  type SlotOffer,
  type SlotOfferAccept,
  type PublicSlotOfferAccept,
  type PublicSlotOfferDecline,
  type SlotOfferCreate,
  type SmartCalendarStats,
  type WaitlistCreate,
  type WaitlistEntry,
} from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { FeatureGuard } from "../../features/feature.guard.js";
import { RequireFeature } from "../../features/require-feature.decorator.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { SmartCalendarService } from "./smart-calendar.service.js";

@Controller("smart-calendar")
@UseGuards(TenantGuard, FeatureGuard)
@RequireFeature("smart_calendar")
export class SmartCalendarController {
  constructor(private readonly smart: SmartCalendarService) {}

  @Get("waitlist")
  async list(@CurrentTenant() tenant: TenantContext): Promise<{ items: WaitlistEntry[] }> {
    return { items: (await this.smart.listWaitlist(tenant.clinicId)).map((item) => waitlistEntrySchema.parse(item)) };
  }

  @Post("waitlist")
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(waitlistCreateSchema)) body: WaitlistCreate,
  ): Promise<WaitlistEntry> {
    return waitlistEntrySchema.parse(await this.smart.createWaitlistEntry(tenant.clinicId, body));
  }

  @Patch("waitlist/:id/status")
  async status(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(waitlistStatusUpdateSchema)) body: { status: "waiting" | "eligible" | "paused" | "cancelled" },
  ): Promise<WaitlistEntry> {
    return waitlistEntrySchema.parse(await this.smart.updateWaitlistStatus(tenant.clinicId, id, body.status));
  }

  @Get("offers")
  async offers(@CurrentTenant() tenant: TenantContext): Promise<{ items: SlotOffer[] }> {
    return { items: (await this.smart.listOffers(tenant.clinicId)).map((item) => slotOfferSchema.parse(item)) };
  }

  @Post("offers")
  async offer(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(slotOfferCreateSchema)) body: SlotOfferCreate,
  ): Promise<SlotOffer> {
    return slotOfferSchema.parse(await this.smart.createOffer(tenant.clinicId, body));
  }

  @Post("offers/accept")
  async accept(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(slotOfferAcceptSchema)) body: SlotOfferAccept,
  ): Promise<{ appointmentId: string }> {
    return this.smart.acceptOffer(tenant.clinicId, tenant.userId, body.token);
  }

  @Get("stats")
  async stats(@CurrentTenant() tenant: TenantContext): Promise<SmartCalendarStats> {
    return smartCalendarStatsSchema.parse(await this.smart.stats(tenant.clinicId));
  }
}

@Controller("public/smart-calendar")
export class PublicSmartCalendarController {
  private readonly attempts = new Map<string, { count: number; resetAt: number }>();
  constructor(private readonly smart: SmartCalendarService) {}

  private checkRateLimit(clientKey: string): boolean {
    const now = Date.now();
    const entry = this.attempts.get(clientKey);
    if (!entry || entry.resetAt <= now) {
      this.attempts.set(clientKey, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    if (entry.count >= 10) return false;
    entry.count += 1;
    return true;
  }

  @Post("offers/accept")
  async accept(
    @Body(new ZodPipe(publicSlotOfferAcceptSchema)) body: PublicSlotOfferAccept,
    @Req() request: { ip?: string; headers?: Record<string, string | string[] | undefined> },
  ): Promise<{ appointmentId: string }> {
    const forwarded = request.headers?.["x-forwarded-for"];
    const client = typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() : request.ip;
    if (!this.checkRateLimit(`${client ?? "unknown"}:${body.clinicId}`)) {
      throw new BadRequestException("Taklif so'rovi vaqtincha cheklangan.");
    }
    try {
      return await this.smart.acceptOffer(body.clinicId, "patient_public", body.token);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new BadRequestException("Taklifni qabul qilib bo'lmadi.");
    }
  }

  @Post("offers/decline")
  async decline(
    @Body(new ZodPipe(publicSlotOfferDeclineSchema)) body: PublicSlotOfferDecline,
    @Req() request: { ip?: string; headers?: Record<string, string | string[] | undefined> },
  ): Promise<{ ok: true }> {
    const forwarded = request.headers?.["x-forwarded-for"];
    const client = typeof forwarded === "string" ? forwarded.split(",")[0]?.trim() : request.ip;
    if (!this.checkRateLimit(`${client ?? "unknown"}:${body.clinicId}`)) {
      throw new BadRequestException("Taklif so'rovi vaqtincha cheklangan.");
    }
    try {
      return await this.smart.declineOffer(body.clinicId, body.token);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new BadRequestException("Taklif javobini qayd qilib bo'lmadi.");
    }
  }
}
