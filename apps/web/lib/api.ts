import { ApiClient } from "@shifoai/api-client";

export function createWebApiClient(
  accessToken?: string | null,
  options?: { credentials?: "include" | "omit" | "same-origin" },
): ApiClient {
  const browser = typeof window !== "undefined";
  const baseUrl = browser
    ? ""
    : process.env["API_INTERNAL_URL"] ??
      process.env["NEXT_PUBLIC_API_URL"] ??
      "http://localhost:4000";
  return new ApiClient(
    baseUrl,
    globalThis.fetch.bind(globalThis),
    accessToken,
    options?.credentials ?? "include",
  );
}
