import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import {
  reportsSummaryQuerySchema,
  reportsSummarySchema,
  type ReportsSummary,
} from "@shifoai/schemas";
import { CurrentTenant, type TenantContext } from "../../auth/current-tenant.decorator.js";
import { TenantGuard } from "../../auth/tenant.guard.js";
import { FeatureGuard } from "../../features/feature.guard.js";
import { RequireFeature } from "../../features/require-feature.decorator.js";
import { ReportsService } from "./reports.service.js";

@Controller("reports")
@UseGuards(TenantGuard, FeatureGuard)
@RequireFeature("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get("summary")
  async summary(
    @CurrentTenant() tenant: TenantContext,
    @Query() query: Record<string, string | undefined>,
  ): Promise<ReportsSummary> {
    const parsed = reportsSummaryQuerySchema.parse(query);
    return reportsSummarySchema.parse(await this.reports.summary(tenant.clinicId, parsed));
  }
}
