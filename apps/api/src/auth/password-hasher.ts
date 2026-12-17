import { PASSWORD_HASH_ALGORITHM } from "@shifoai/schemas";

export interface PasswordHasher {
  readonly algorithm: typeof PASSWORD_HASH_ALGORITHM;
  hash(password: string): Promise<string>;
  verify(password: string, passwordHash: string): Promise<boolean>;
}

export const passwordHashAlgorithm = PASSWORD_HASH_ALGORITHM;
