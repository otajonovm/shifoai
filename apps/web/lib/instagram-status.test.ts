import { expect, it } from "vitest";
import {
  instagramAccountCheckSummary,
  instagramConnectSuccessMessage,
  instagramConversationsCheckSummary,
  instagramOAuthErrorMessage,
  instagramTokenDebugSummary,
  instagramWebhookLabel,
  instagramWebhookTestMessage,
} from "./instagram-status.js";

it("returns a warm success message after Instagram connects", () => {
  expect(instagramConnectSuccessMessage()).toContain("ulandi");
});

it("maps Instagram OAuth callback errors to actionable Uzbek copy", () => {
  expect(instagramOAuthErrorMessage("access_denied")).toMatch(/bekor qilindi/);
  expect(instagramOAuthErrorMessage("profile_failed")).toMatch(/Professional Instagram/);
  expect(instagramOAuthErrorMessage("token_exchange_failed")).toMatch(/tokenini olishda xato/);
  expect(instagramOAuthErrorMessage("oauth_failed")).toMatch(/Qayta urinib ko'ring/);
  expect(instagramOAuthErrorMessage(null)).toBeNull();
});

it("labels Instagram webhook subscription status in Uzbek", () => {
  expect(instagramWebhookLabel(true)).toBe("Faol");
  expect(instagramWebhookLabel(false)).toBe("Faol emas");
  expect(instagramWebhookTestMessage(true)).toMatch(/faol/);
  expect(instagramWebhookTestMessage(false)).toMatch(/faol emas/);
});

it("summarizes sanitized Instagram diagnostics in Uzbek", () => {
  expect(
    instagramTokenDebugSummary({
      ok: true,
      isValid: true,
      type: "USER",
      scopes: ["instagram_manage_messages"],
      granularScopes: [{ scope: "instagram_manage_messages", targetIdsCount: 1 }],
      expiresAt: null,
      dataAccessExpiresAt: null,
      error: null,
    }),
  ).toMatch(/Token yaroqli/);
  expect(
    instagramConversationsCheckSummary({
      ok: false,
      count: null,
      latestUpdatedTime: null,
      error: { code: 190, error_subcode: 463, message: "Session has expired" },
    }),
  ).toContain("code 190");
  expect(
    instagramAccountCheckSummary({ ok: true, accountType: "BUSINESS", error: null }),
  ).toBe("Hisob turi: BUSINESS.");
  expect(instagramAccountCheckSummary({ ok: true, accountType: null, error: null })).toBe(
    "Hisob tasdiqlandi.",
  );
});
