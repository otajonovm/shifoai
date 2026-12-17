import { randomBytes } from "node:crypto";
import { hash } from "@node-rs/argon2";

/** Match apps/api PasswordService (argon2id). */
export const ARGON2_OPTIONS = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
  algorithm: 2,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export function generateOneTimePassword(): string {
  return randomBytes(18).toString("base64url");
}

/**
 * Resolve owner password without hardcoding.
 * Priority: --password-env → generated one-time password.
 */
export function resolvePassword(passwordEnv?: string): {
  password: string;
  generated: boolean;
} {
  if (passwordEnv) {
    const value = process.env[passwordEnv];
    if (!value || value.length < 8) {
      throw new Error(
        `Environment variable ${passwordEnv} is missing or shorter than 8 characters.`,
      );
    }
    return { password: value, generated: false };
  }
  return { password: generateOneTimePassword(), generated: true };
}
