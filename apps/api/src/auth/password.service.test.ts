import { expect, it } from "vitest";
import { PasswordService } from "./password.service.js";

it("hashes and verifies with argon2id", async () => {
  const passwords = new PasswordService();
  const hashed = await passwords.hash("Demo1234!");
  expect(hashed.includes("argon2")).toBe(true);
  await expect(passwords.verify("Demo1234!", hashed)).resolves.toBe(true);
  await expect(passwords.verify("wrong-password", hashed)).resolves.toBe(false);
});
