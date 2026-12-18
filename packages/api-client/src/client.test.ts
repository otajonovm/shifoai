import { describe, expect, it } from "vitest";
import { ApiClient, type FetchLike } from "./client.js";

const disconnected = {
  status: "disconnected",
  businessConnectionId: null,
  businessConnectionSummary: null,
  botConfigured: false,
  botUsername: null,
  webhookPath: "/webhooks/telegram",
  webhookUrl: null,
  account: null,
  isEnabled: null,
  canReply: null,
  lastSyncedAt: null,
  doctorLinked: false,
  pendingLink: null,
};

describe("ApiClient", () => {
  it("parses a health payload", async () => {
    const fetchFn: FetchLike = (input) => {
      expect(input).toBe("http://localhost:4000/health");
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ status: "ok", service: "api" }),
      });
    };
    const client = new ApiClient("http://localhost:4000/", fetchFn);
    await expect(client.getHealth()).resolves.toEqual({ status: "ok", service: "api" });
  });

  it("reports status without the response body", async () => {
    const fetchFn: FetchLike = () =>
      Promise.resolve({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ phone: "+998901112233" }),
      });
    const client = new ApiClient("http://localhost:4000", fetchFn);
    await expect(client.getHealth()).rejects.toThrow("Request failed with status 500");
    await expect(client.getHealth()).rejects.toThrow(/^(?![\s\S]*998)/);
  });

  it("loads the telegram connection for the signed-in clinic", async () => {
    const fetchFn: FetchLike = (input, init) => {
      expect(input).toBe("http://localhost:4000/api/v1/channels/telegram");
      expect(init?.method).toBe("GET");
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer token");
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(disconnected),
      });
    };
    const client = new ApiClient("http://localhost:4000", fetchFn, "token");
    await expect(client.getTelegramConnection()).resolves.toEqual(disconnected);
  });
});
