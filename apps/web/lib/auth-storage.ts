/** Access tokens stay in memory only; reload restores via httpOnly refresh cookie. */
let accessTokenMemory: string | null = null;

export function readAccessToken(): string | null {
  return accessTokenMemory;
}

export function writeAccessToken(token: string | null): void {
  accessTokenMemory = token;
}
