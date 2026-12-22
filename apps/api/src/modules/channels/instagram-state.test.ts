import { expect, it } from "vitest";
import {
  readMetaAppConfig,
  sanitizeInstagramOAuthError,
  signInstagramOAuthState,
  verifyInstagramOAuthState,
} from "./instagram-state.js";

const env = { JWT_ACCESS_SECRET: "state-secret-for-tests" };

it("accepts a freshly signed OAuth state for the clinic", () => {
  const state = signInstagramOAuthState("clinic01nur", env, 1_000);
  const parsed = verifyInstagramOAuthState(state, env, 1_500);
  expect(parsed?.clinicId).toBe("clinic01nur");
});

it("rejects a tampered or expired OAuth state", () => {
  const state = signInstagramOAuthState("clinic01nur", env, 1_000);
  expect(verifyInstagramOAuthState(`${state}x`, env, 1_500)).toBeNull();
  expect(verifyInstagramOAuthState(state, env, 1_000 + 11 * 60 * 1000)).toBeNull();
  expect(verifyInstagramOAuthState("not-a-state", env, 1_500)).toBeNull();
});

it("treats META_LOGIN_CONFIG_ID as optional Unified Login config", () => {
  expect(
    readMetaAppConfig({
      META_APP_ID: "app-id-test",
      META_APP_SECRET: "app-secret-test",
    }),
  ).toMatchObject({ configured: true, unifiedLogin: false, loginConfigId: "" });
  expect(
    readMetaAppConfig({
      META_APP_ID: "app-id-test",
      META_APP_SECRET: "app-secret-test",
      META_LOGIN_CONFIG_ID: "login-config-test",
    }),
  ).toMatchObject({
    configured: true,
    unifiedLogin: true,
    loginConfigId: "login-config-test",
  });
});

it("keeps known Instagram OAuth error codes and hides unknown ones", () => {
  expect(sanitizeInstagramOAuthError("access_denied")).toBe("access_denied");
  expect(sanitizeInstagramOAuthError("profile_failed")).toBe("profile_failed");
  expect(sanitizeInstagramOAuthError("token_exchange_failed")).toBe("token_exchange_failed");
  expect(sanitizeInstagramOAuthError("secret-token-value")).toBe("oauth_failed");
});
