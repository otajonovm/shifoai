import { describe, expect, it } from "vitest";
import { canUnlinkSignInMethod, signInMethodCount } from "./sign-in-methods.js";

describe("sign-in method protection", () => {
  it("counts password, Google, and Telegram", () => {
    expect(
      signInMethodCount({
        passwordHash: "hash",
        googleSub: "sub",
        telegramUserId: 9n,
      }),
    ).toBe(3);
  });

  it("blocks removing the last remaining method", () => {
    expect(
      canUnlinkSignInMethod(
        { passwordHash: "", googleSub: "sub", telegramUserId: null },
        "google",
      ),
    ).toBe(false);
    expect(
      canUnlinkSignInMethod(
        { passwordHash: "hash", googleSub: "sub", telegramUserId: null },
        "google",
      ),
    ).toBe(true);
  });
});
