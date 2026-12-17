import { createHmac } from "node:crypto";
import { AES_KEY_BYTES, CryptoError } from "./envelope.js";

export function blindIndex(value: string, key: Uint8Array): string {
  const normalized = value.normalize("NFKC").trim().toLowerCase();
  if (normalized.length === 0) {
    throw new CryptoError("Blind index value is empty");
  }
  if (key.byteLength !== AES_KEY_BYTES) {
    throw new CryptoError("Expected a 32-byte key");
  }
  return createHmac("sha256", Buffer.from(key)).update(normalized, "utf8").digest("hex");
}
