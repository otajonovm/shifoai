import { describe, expect, it } from "vitest";
import { sanitizeAdminErrorSummary } from "./pii.js";

describe("admin PII sanitizer", () => {
  it("masks phones and emails in technical summaries", () => {
    const summary = sanitizeAdminErrorSummary(
      "Webhook failed for +998901112233 doctor@clinic.uz timeout",
    );
    expect(summary).not.toContain("+998901112233");
    expect(summary).not.toContain("doctor@clinic.uz");
    expect(summary).toContain("[phone]");
    expect(summary).toContain("[email]");
  });

  it("drops summaries that mention patient records", () => {
    expect(sanitizeAdminErrorSummary("timeout for patient Dilnoza")).toBe("handler_failed");
  });
});
