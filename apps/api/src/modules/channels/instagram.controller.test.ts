import { expect, it } from "vitest";
import type { Request } from "express";
import type { InstagramConnectionTest } from "@shifoai/schemas";
import type { TenantContext } from "../../auth/current-tenant.decorator.js";
import { InstagramChannelsController } from "./instagram.controller.js";
import type { InstagramChannelService } from "./instagram.service.js";

const tenant: TenantContext = { userId: "user_1", clinicId: "clinic01nur", role: "OWNER" };
const csrf = { headers: { "x-requested-with": "XMLHttpRequest" } } as unknown as Request;

const testResult: InstagramConnectionTest = {
  ok: true,
  username: "clinic_ig",
  igAccountId: "ig-account-1",
  status: "connected",
  message: "Instagram ulanishi tasdiqlandi.",
  profile: { igAccountId: "ig-account-1", username: "clinic_ig", displayName: "Clinic IG" },
  webhookSubscribed: true,
  subscribedApps: [{ id: "app-1", name: "ShifoAI", subscribed_fields: ["messages"] }],
  subscriptionError: null,
  tokenDebug: {
    ok: true,
    isValid: true,
    type: "USER",
    scopes: ["instagram_manage_messages"],
    granularScopes: [{ scope: "instagram_manage_messages", targetIdsCount: 1 }],
    expiresAt: null,
    dataAccessExpiresAt: null,
    error: null,
  },
  conversationsCheck: {
    ok: false,
    count: null,
    latestUpdatedTime: null,
    error: { code: 190, error_subcode: 463, message: "Session has expired" },
  },
  accountCheck: { ok: true, accountType: "BUSINESS", error: null },
};

it("returns the Instagram test payload including sanitized diagnostics", async () => {
  const controller = new InstagramChannelsController({
    testConnection: async (clinicId: string) => {
      expect(clinicId).toBe("clinic01nur");
      return testResult;
    },
  } as unknown as InstagramChannelService);

  await expect(controller.test(tenant, csrf)).resolves.toEqual(testResult);
});
