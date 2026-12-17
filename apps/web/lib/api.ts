import { ApiClient } from "@shifoai/api-client";

const DEFAULT_API_URL = "http://localhost:4000";

export function createWebApiClient(): ApiClient {
  const configured = process.env["NEXT_PUBLIC_API_URL"];
  const baseUrl = configured && configured.length > 0 ? configured : DEFAULT_API_URL;
  return new ApiClient(baseUrl);
}
