export function readAdminEncryptionKey(env: NodeJS.ProcessEnv = process.env): Uint8Array {
  const raw = env["DATA_ENCRYPTION_KEY"]?.trim();
  if (!raw) {
    throw new Error("DATA_ENCRYPTION_KEY is required");
  }
  const key = Buffer.from(raw, "base64");
  if (key.byteLength !== 32) {
    throw new Error("DATA_ENCRYPTION_KEY must be 32 bytes of base64");
  }
  return key;
}
