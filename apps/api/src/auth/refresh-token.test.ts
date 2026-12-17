import { describe, expect, it } from "vitest";
import { decideRefresh, REFRESH_COOKIE, type StoredRefreshToken } from "./refresh-token.js";

const now = new Date("2026-12-17T00:00:00.000Z");

function token(overrides: Partial<StoredRefreshToken> = {}): StoredRefreshToken {
  return {
    familyId: "fam_1",
    replacedById: null,
    revokedAt: null,
    expiresAt: new Date("2026-12-31T00:00:00.000Z"),
    ...overrides,
  };
}

describe("decideRefresh", () => {
  it("accepts a live token and treats rotation or revocation as reuse", () => {
    expect(decideRefresh(token(), now)).toBe("accept");
    expect(decideRefresh(token({ replacedById: "next_token" }), now)).toBe("reuse");
    expect(decideRefresh(token({ revokedAt: now }), now)).toBe("reuse");
    expect(decideRefresh(token({ expiresAt: now }), now)).toBe("expired");
  });

  it("uses the shared strict refresh cookie", () => {
    expect(REFRESH_COOKIE).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "strict",
    });
  });
});
