import { expect, it } from "vitest";
import { LoginLockoutService } from "./login-lockout.service.js";

it("falls back safely when redis is unavailable", async () => {
  process.env["REDIS_HOST"] = "127.0.0.1";
  process.env["REDIS_PORT"] = "1";
  const lockout = new LoginLockoutService();
  await expect(lockout.isLocked("doctor@shifoai.uz")).resolves.toBe(false);
  await expect(lockout.registerFailure("doctor@shifoai.uz")).resolves.toBeUndefined();
  await lockout.onModuleDestroy();
});
