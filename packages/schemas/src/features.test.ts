import { describe, expect, it } from "vitest";
import { FEATURES, featureTariffDefault, resolveFeatureEnabled } from "./features.js";

describe("feature registry", () => {
  it("resolves override over tariff default", () => {
    expect(featureTariffDefault("ai_instagram", "trial")).toBe(false);
    expect(resolveFeatureEnabled("ai_instagram", "trial", undefined)).toBe(false);
    expect(resolveFeatureEnabled("ai_instagram", "trial", true)).toBe(true);
    expect(resolveFeatureEnabled("reports", "pro", false)).toBe(false);
  });

  it("covers the required product feature keys", () => {
    const keys = FEATURES.map((feature) => feature.key);
    for (const key of [
      "ai_telegram",
      "ai_instagram",
      "instagram_channel",
      "doctor_bot",
      "doctor_voice_commands",
      "mini_app",
      "daily_digests",
      "checkout_payments",
      "reports",
      "recall",
      "smart_calendar",
      "ai_style_learning",
      "login_google",
      "login_telegram",
    ]) {
      expect(keys).toContain(key);
    }
    expect(featureTariffDefault("login_google", "trial")).toBe(true);
    expect(featureTariffDefault("login_telegram", "pro")).toBe(true);
  });
});
