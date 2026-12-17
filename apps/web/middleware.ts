import { NextResponse, type NextRequest } from "next/server";

/**
 * Refresh cookie is path-scoped to /api/v1/auth, so page navigations cannot
 * see it. Auth gating is handled client-side via AuthProvider + /auth/refresh.
 */
export function middleware(_request: NextRequest) {
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
