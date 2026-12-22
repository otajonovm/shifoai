import { expect, it } from "vitest";
import {
  instagramConnectSuccessMessage,
  instagramOAuthErrorMessage,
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
