import { REFRESH_COOKIE_POLICY, type RefreshCookiePolicy } from "@shifoai/schemas";

export interface StoredRefreshToken {
  familyId: string;
  replacedById: string | null;
  revokedAt: Date | null;
  expiresAt: Date;
}

export type RefreshDecision = "accept" | "expired" | "reuse";

export const REFRESH_COOKIE: RefreshCookiePolicy = REFRESH_COOKIE_POLICY;

export function decideRefresh(token: StoredRefreshToken, now: Date): RefreshDecision {
  if (token.replacedById !== null || token.revokedAt !== null) {
    return "reuse";
  }
  if (token.expiresAt.getTime() <= now.getTime()) {
    return "expired";
  }
  return "accept";
}
