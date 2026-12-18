import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { expect, it } from "vitest";
import type { Request } from "express";
import { telegramLinkRequestSchema, type TelegramConnection } from "@shifoai/schemas";
import type { TenantContext } from "../../auth/current-tenant.decorator.js";
import { ZodPipe } from "../../common/zod.pipe.js";
import { ChannelsController } from "./channels.controller.js";
import type { ChannelsService } from "./channels.service.js";

const tenant: TenantContext = { userId: "user_1", clinicId: "clinic_1", role: "OWNER" };
const csrf = { headers: { "x-requested-with": "XMLHttpRequest" } } as unknown as Request;

const connection = {
  status: "disconnected",
  businessConnectionId: null,
  businessConnectionSummary: null,
  botConfigured: false,
  botUsername: null,
  webhookPath: "/webhooks/telegram",
  webhookUrl: null,
  account: null,
  isEnabled: null,
  canReply: null,
  lastSyncedAt: null,
  doctorLinked: false,
  pendingLink: null,
} satisfies TelegramConnection;

function controller(overrides: Partial<ChannelsService> = {}): ChannelsController {
  const service = {
    getStatus: async () => connection,
    createConnectToken: async () => ({
      code: "code_1",
      deepLink: null,
      expiresAt: "2026-12-18T12:00:00.000Z",
      botUsername: null,
    }),
    linkManual: async () => ({ ...connection, status: "connected" as const }),
    testConnection: async () => ({
      ok: false,
      mode: "demo" as const,
      botUsername: null,
      businessConnectionOk: null,
      status: "disconnected" as const,
      message: "Telegram bot token sozlanmagan. Demo rejimida ulanishni tekshirib bo'lmaydi.",
    }),
    disconnect: async () => connection,
    ...overrides,
  };
  return new ChannelsController(service as ChannelsService);
}

it("returns the clinic telegram status", async () => {
  const seen: string[] = [];
  const result = await controller({
    getStatus: async (clinicId: string) => {
      seen.push(clinicId);
      return connection;
    },
  }).getTelegram(tenant);
  expect(seen).toEqual(["clinic_1"]);
  expect(result.status).toBe("disconnected");
});

it("requires a CSRF marker before issuing a connect code", async () => {
  await expect(
    controller().connectToken(tenant, { headers: {} } as unknown as Request),
  ).rejects.toBeInstanceOf(
    ForbiddenException,
  );
  const issued = await controller().connectToken(tenant, csrf);
  expect(issued.code).toBe("code_1");
});

it("rejects an empty business connection id", () => {
  const pipe = new ZodPipe(telegramLinkRequestSchema);
  expect(() => pipe.transform({ businessConnectionId: "" })).toThrow(BadRequestException);
  expect(() => pipe.transform({ businessConnectionId: "pending_nur" })).toThrow(
    /Haqiqiy business_connection_id/,
  );
});

it("disconnects only after the CSRF check", async () => {
  let called = false;
  const api = controller({
    disconnect: async () => {
      called = true;
      return connection;
    },
  });
  await expect(api.disconnect(tenant, { headers: {} } as unknown as Request)).rejects.toBeInstanceOf(
    ForbiddenException,
  );
  expect(called).toBe(false);
  expect((await api.disconnect(tenant, csrf)).status).toBe("disconnected");
});
