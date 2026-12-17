import { dashboardShellSchema, type AppSurface, type DashboardShell } from "@shifoai/schemas";
import { createWebApiClient } from "./api";

export function loadDashboardShell(surface: AppSurface): DashboardShell {
  const api = createWebApiClient();
  return dashboardShellSchema.parse({
    product: "ShifoAI",
    locale: "uz-Latn",
    surface,
    apiConfigured: api.baseUrl.length > 0,
  });
}
