import { expect, it, vi } from "vitest";
import { encryptString, serializeEnvelope } from "@shifoai/crypto";
import { sendClinicInstagramText } from "./instagram-outbound.js";

it("decrypts the clinic token and posts to Instagram me/messages", async () => {
  const key = Buffer.alloc(32, 7);
  vi.stubEnv("DATA_ENCRYPTION_KEY", key.toString("base64"));
  vi.stubEnv("INSTAGRAM_GRAPH_VERSION", "v21.0");
  const sealed = serializeEnvelope(encryptString("long-lived-token", key));
  const prisma = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $executeRaw: async () => 0,
        instagramConnection: {
          findUnique: async () => ({
            accessTokenEnc: sealed,
            status: "connected",
            igAccountId: "ig-account-1",
          }),
        },
      }),
  };
  const fetchFn = vi.fn(async (input: URL | string) => {
    expect(String(input)).toContain("https://graph.instagram.com/v21.0/me/messages");
    return {
      ok: true,
      json: async () => ({ message_id: "mid_out" }),
    };
  });

  const sent = await sendClinicInstagramText(
    prisma as never,
    { clinicId: "clinic01nur", recipientId: "patient_1", text: "Salom" },
    fetchFn as unknown as typeof fetch,
  );
  expect(sent).toEqual({ externalMessageId: "mid_out" });
  vi.unstubAllEnvs();
});

it("posts Unified Login DMs to graph.facebook.com/{igAccountId}/messages", async () => {
  const key = Buffer.alloc(32, 7);
  vi.stubEnv("DATA_ENCRYPTION_KEY", key.toString("base64"));
  vi.stubEnv("INSTAGRAM_GRAPH_VERSION", "v21.0");
  vi.stubEnv("META_LOGIN_CONFIG_ID", "login-config-test");
  const sealed = serializeEnvelope(encryptString("suat-token", key));
  const prisma = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        $executeRaw: async () => 0,
        instagramConnection: {
          findUnique: async () => ({
            accessTokenEnc: sealed,
            status: "connected",
            igAccountId: "ig-account-1",
          }),
        },
      }),
  };
  const fetchFn = vi.fn(async (input: URL | string) => {
    expect(String(input)).toBe("https://graph.facebook.com/v21.0/ig-account-1/messages");
    return {
      ok: true,
      json: async () => ({ message_id: "mid_out" }),
    };
  });

  const sent = await sendClinicInstagramText(
    prisma as never,
    { clinicId: "clinic01nur", recipientId: "patient_1", text: "Salom" },
    fetchFn as unknown as typeof fetch,
  );
  expect(sent).toEqual({ externalMessageId: "mid_out" });
  vi.unstubAllEnvs();
});
