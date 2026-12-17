import {
  decryptString,
  encryptString,
  parseEnvelope,
  serializeEnvelope,
} from "@shifoai/crypto";

export function sealTotpSecret(secret: string, key: Uint8Array): string {
  return serializeEnvelope(encryptString(secret, key));
}

export function openTotpSecret(sealed: string, key: Uint8Array): string {
  return decryptString(parseEnvelope(sealed), key);
}
