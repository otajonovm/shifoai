import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import {
  appointmentCheckoutSchema,
  appointmentCreateSchema,
  appointmentListQuerySchema,
  appointmentListResponseSchema,
  appointmentSchema,
  appointmentSettleDebtSchema,
  appointmentStatusUpdateSchema,
  appointmentUpdateSchema,
  availableSlotsQuerySchema,
  availableSlotsResponseSchema,
  todayDashboardResponseSchema,
  type Appointment,
  type AppointmentCheckout,
  type AppointmentCreate,
  type AppointmentListResponse,
  type AppointmentSettleDebt,
  type AppointmentStatusUpdate,
  type AppointmentUpdate,
  type AvailableSlotsResponse,
  type TodayDashboardResponse,
} from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { FeatureGuard } from "../../features/feature.guard.js";
import { RequireFeature } from "../../features/require-feature.decorator.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { AppointmentsService } from "./appointments.service.js";

@Controller()
@UseGuards(TenantGuard)
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get("dashboard/today")
  async today(@CurrentTenant() tenant: TenantContext): Promise<TodayDashboardResponse> {
    return todayDashboardResponseSchema.parse(await this.appointments.today(tenant.clinicId));
  }

  @Get("appointments/slots")
  async slots(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: Record<string, string | undefined>,
  ): Promise<AvailableSlotsResponse> {
    const parsed = availableSlotsQuerySchema.parse(query);
    return availableSlotsResponseSchema.parse(
      await this.appointments.slots(tenant.clinicId, parsed),
    );
  }

  @Get("appointments")
  async list(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: Record<string, string | undefined>,
  ): Promise<AppointmentListResponse> {
    const parsed = appointmentListQuerySchema.parse(query);
    const items = await this.appointments.list(tenant.clinicId, parsed);
    return appointmentListResponseSchema.parse({ items });
  }

  @Get("appointments/:id")
  async getById(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
  ): Promise<Appointment> {
    return appointmentSchema.parse(await this.appointments.getById(tenant.clinicId, id));
  }

  @Post("appointments")
  async create(
    @CurrentTenant() tenant: TenantContext,
    @Body(new ZodPipe(appointmentCreateSchema)) body: AppointmentCreate,
  ): Promise<Appointment> {
    return appointmentSchema.parse(
      await this.appointments.create(tenant.clinicId, tenant.userId, body),
    );
  }

  @Patch("appointments/:id")
  async update(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(appointmentUpdateSchema)) body: AppointmentUpdate,
  ): Promise<Appointment> {
    return appointmentSchema.parse(
      await this.appointments.update(tenant.clinicId, tenant.userId, id, body),
    );
  }

  @Patch("appointments/:id/status")
  async updateStatus(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(appointmentStatusUpdateSchema)) body: AppointmentStatusUpdate,
  ): Promise<Appointment> {
    return appointmentSchema.parse(
      await this.appointments.updateStatus(tenant.clinicId, tenant.userId, id, body),
    );
  }

  @Patch("appointments/:id/checkout")
  @UseGuards(FeatureGuard)
  @RequireFeature("checkout_payments")
  async checkout(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(appointmentCheckoutSchema)) body: AppointmentCheckout,
  ): Promise<Appointment> {
    return appointmentSchema.parse(
      await this.appointments.checkout(tenant.clinicId, tenant.userId, id, body),
    );
  }

  @Post("appointments/:id/settle-debt")
  @UseGuards(FeatureGuard)
  @RequireFeature("checkout_payments")
  async settleDebt(
    @CurrentTenant() tenant: TenantContext,
    @Param("id") id: string,
    @Body(new ZodPipe(appointmentSettleDebtSchema)) body: AppointmentSettleDebt,
  ): Promise<Appointment> {
    return appointmentSchema.parse(
      await this.appointments.settleDebt(tenant.clinicId, tenant.userId, id, body),
    );
  }
}
