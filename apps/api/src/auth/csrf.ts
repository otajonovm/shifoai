import { ForbiddenException } from "@nestjs/common";
import type { Request } from "express";

function allowedOrigins(): Set<string> {
  const origin = process.env["WEB_ORIGIN"];
  return new Set(
    [origin, "http://localhost:3000", "http://127.0.0.1:3000"].filter(
      (value): value is string => Boolean(value && value.length > 0),
    ),
  );
}

/** Cookie-authenticated auth mutations must prove browser origin or XHR marker. */
export function assertAuthCsrf(req: Request): void {
  const origins = allowedOrigins();
  const origin = req.headers.origin;
  if (typeof origin === "string" && origins.has(origin)) {
    return;
  }

  const requestedWith = req.headers["x-requested-with"];
  if (typeof requestedWith === "string" && requestedWith.toLowerCase() === "xmlhttprequest") {
    return;
  }

  // Same-origin Next rewrite may omit Origin; require Sec-Fetch-Site or Referer allowlist.
  const secFetchSite = req.headers["sec-fetch-site"];
  if (secFetchSite === "same-origin" || secFetchSite === "same-site") {
    return;
  }

  const referer = req.headers.referer;
  if (typeof referer === "string") {
    try {
      const refererOrigin = new URL(referer).origin;
      if (origins.has(refererOrigin)) {
        return;
      }
    } catch {
      // ignore invalid referer
    }
  }

  throw new ForbiddenException("CSRF tekshiruvi muvaffaqiyatsiz.");
}
