import { healthResponseSchema, type HealthResponse } from "@shifoai/schemas";

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export interface FetchLike {
  (input: string): Promise<FetchResponseLike>;
}

export class ApiClient {
  readonly baseUrl: string;

  constructor(
    baseUrl: string,
    private readonly fetchFn: FetchLike = globalThis.fetch as FetchLike,
  ) {
    this.baseUrl = new URL(baseUrl).toString().replace(/\/$/, "");
  }

  async getHealth(): Promise<HealthResponse> {
    const response = await this.fetchFn(`${this.baseUrl}/health`);
    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}`);
    }
    return healthResponseSchema.parse(await response.json());
  }
}
