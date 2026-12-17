import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const AES_KEY_BYTES = 32;

export interface CipherEnvelope {
  v: 1;
  alg: "A256GCM";
  iv: string;
  tag: string;
  ciphertext: string;
}

export class CryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CryptoError";
  }
}

function asKey(key: Uint8Array): Buffer {
  if (key.byteLength !== AES_KEY_BYTES) {
    throw new CryptoError("Expected a 32-byte key");
  }
  return Buffer.from(key);
}

export function encryptString(plaintext: string, key: Uint8Array): CipherEnvelope {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", asKey(key), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: 1,
    alg: "A256GCM",
    iv: iv.toString("base64url"),
    tag: tag.toString("base64url"),
    ciphertext: ciphertext.toString("base64url"),
  };
}

export function decryptString(envelope: CipherEnvelope, key: Uint8Array): string {
  if (envelope.v !== 1 || envelope.alg !== "A256GCM") {
    throw new CryptoError("Invalid cipher envelope");
  }
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      asKey(key),
      Buffer.from(envelope.iv, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertext, "base64url")),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch (error) {
    if (error instanceof CryptoError) {
      throw error;
    }
    throw new CryptoError("Unable to decrypt");
  }
}

export function serializeEnvelope(envelope: CipherEnvelope): string {
  return JSON.stringify(envelope);
}

export function parseEnvelope(serialized: string): CipherEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    throw new CryptoError("Invalid cipher envelope");
  }
  if (!isEnvelope(parsed)) {
    throw new CryptoError("Invalid cipher envelope");
  }
  return parsed;
}

function isEnvelope(value: unknown): value is CipherEnvelope {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    record["v"] === 1 &&
    record["alg"] === "A256GCM" &&
    typeof record["iv"] === "string" &&
    typeof record["tag"] === "string" &&
    typeof record["ciphertext"] === "string"
  );
}
