import {
  decryptString,
  encryptString,
  parseEnvelope,
  serializeEnvelope,
} from "@shifoai/crypto";

export function sealInstagramToken(token: string, key: Uint8Array): string {
  return serializeEnvelope(encryptString(token, key));
}

export function openInstagramToken(sealed: string, key: Uint8Array): string {
  return decryptString(parseEnvelope(sealed), key);
}
