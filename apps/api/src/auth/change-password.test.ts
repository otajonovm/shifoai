import { describe, expect, it } from "vitest";
import { authChangePasswordRequestSchema } from "@shifoai/schemas";

describe("change password payload", () => {
  it("requires current and new passwords of at least 8 characters", () => {
    expect(
      authChangePasswordRequestSchema.parse({
        currentPassword: "Demo1234!",
        newPassword: "YangiParol1",
      }).newPassword,
    ).toBe("YangiParol1");
    expect(() =>
      authChangePasswordRequestSchema.parse({
        currentPassword: "short",
        newPassword: "YangiParol1",
      }),
    ).toThrow();
    expect(() =>
      authChangePasswordRequestSchema.parse({
        currentPassword: "Demo1234!",
        newPassword: "short",
      }),
    ).toThrow();
  });
});
