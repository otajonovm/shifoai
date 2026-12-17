import { z } from "zod";

export const appSurfaceSchema = z.enum(["dashboard", "miniapp", "admin"]);
export type AppSurface = z.infer<typeof appSurfaceSchema>;

export const dashboardShellSchema = z.strictObject({
  product: z.literal("ShifoAI"),
  locale: z.literal("uz-Latn"),
  surface: appSurfaceSchema,
  apiConfigured: z.boolean(),
});
export type DashboardShell = z.infer<typeof dashboardShellSchema>;
