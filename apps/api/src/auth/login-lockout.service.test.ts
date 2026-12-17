import { expect, it } from "vitest";
import { LoginLockoutService } from "./login-lockout.service.js";

it("uses in-memory fallback when redis is unavailable", async () => {
  process.env["REDIS_HOST"] = "127.0.0.1";
  process.env["REDIS_PORT"] = "1";
  const lockout = new LoginLockoutService();
  const id = `doctor-fallback-${Date.now()}@shifoai.uz`;
  await expect(lockout.isLocked(id)).resolves.toBe(false);
  for (let i = 0; i < 5; i += 1) {
    await lockout.registerFailure(id, "203.0.113.10");
  }
  await expect(lockout.isLocked(id)).resolves.toBe(true);
  await lockout.clear(id);
  await expect(lockout.isLocked(id)).resolves.toBe(false);
  await lockout.onModuleDestroy();
});
