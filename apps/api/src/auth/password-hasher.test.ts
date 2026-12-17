import { expect, it } from "vitest";
import { passwordHashAlgorithm } from "./password-hasher.js";

it("names argon2id as the password hash", () => {
  expect(passwordHashAlgorithm).toBe("argon2id");
});
