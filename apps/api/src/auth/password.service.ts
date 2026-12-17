import { Injectable } from "@nestjs/common";
import { hash, verify } from "@node-rs/argon2";
import { PASSWORD_HASH_ALGORITHM } from "@shifoai/schemas";
import type { PasswordHasher } from "./password-hasher.js";

const ARGON2_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
  algorithm: 2,
} as const;

@Injectable()
export class PasswordService implements PasswordHasher {
  readonly algorithm = PASSWORD_HASH_ALGORITHM;

  hash(password: string): Promise<string> {
    return hash(password, ARGON2_OPTIONS);
  }

  verify(password: string, passwordHash: string): Promise<boolean> {
    return verify(passwordHash, password, ARGON2_OPTIONS);
  }
}
