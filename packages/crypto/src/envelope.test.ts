import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { blindIndex } from "./blind-index.js";
import { decryptString, encryptString, parseEnvelope, serializeEnvelope } from "./envelope.js";

const secret = "JBSWY3DPEHPK3PXP";

describe("AES-256-GCM envelopes", () => {
  it("round-trips a secret without putting it in the serialized envelope", () => {
    const key = randomBytes(32);
    const first = encryptString(secret, key);
    const second = encryptString(secret, key);
    const serialized = serializeEnvelope(first);
    expect(serialized).not.toContain(secret);
    expect(first.ciphertext).not.toBe(second.ciphertext);
    expect(decryptString(parseEnvelope(serialized), key)).toBe(secret);
  });

  it("rejects a tampered envelope, the wrong key, and a short key", () => {
    const key = randomBytes(32);
    const envelope = encryptString(secret, key);
    const tagBytes = Buffer.from(envelope.tag, "base64url");
    tagBytes[0] = tagBytes[0]! ^ 0xff;
    const tampered = {
      ...envelope,
      tag: tagBytes.toString("base64url"),
    };
    expect(() => decryptString(tampered, key)).toThrow("Unable to decrypt");
    const otherKey = randomBytes(32);
    expect(() => decryptString(envelope, otherKey)).toThrow("Unable to decrypt");
    expect(() => encryptString(secret, key.subarray(0, 16))).toThrow("Expected a 32-byte key");
    expect(() => parseEnvelope("{")).toThrow("Invalid cipher envelope");
  });
});

describe("blindIndex", () => {
  it("is stable for normalized values and changes with the key", () => {
    const key = new Uint8Array(32).fill(7);
    const other = new Uint8Array(32).fill(8);
    expect(blindIndex(" +998901112233 ", key)).toBe(blindIndex("+998901112233", key));
    expect(blindIndex("Patient@Example.com", key)).toBe(blindIndex("patient@example.com", key));
    expect(blindIndex("patient@example.com", key)).not.toBe(blindIndex("patient@example.com", other));
    expect(() => blindIndex("   ", key)).toThrow("Blind index value is empty");
  });
});
