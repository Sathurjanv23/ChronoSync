import { ForbiddenException } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function extractOrigin(urlValue: string): string | null {
  try {
    return new URL(urlValue).origin;
  } catch {
    return null;
  }
}

/**
 * Enforces trusted-origin validation on state-changing HTTP requests to mitigate CSRF
 * alongside HttpOnly SameSite cookies.
 *
 * Policy:
 * - Safe methods (GET, HEAD, OPTIONS) pass through.
 * - Sec-Fetch-Site: cross-site is always rejected on mutations.
 * - If Origin header is present (including "null"), it must match an allowed origin.
 * - If Origin is absent and Referer is present, Referer's origin must match an allowed origin.
 * - If both Origin and Referer are absent on a cookie-authenticated mutation, reject unless
 *   Sec-Fetch-Site is explicitly "same-origin" (prevents bypassing CSRF checks by stripping headers).
 * - Unauthenticated non-browser mutations (e.g., initial /auth/login without cookies) with no
 *   Origin/Referer are permitted unless Sec-Fetch-Site indicates cross-site.
 */
export function createOriginCheckMiddleware(allowedOrigins: string[]) {
  const allowedSet = new Set(allowedOrigins);

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!MUTATION_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const secFetchSiteHeader = req.headers['sec-fetch-site'];
    const secFetchSite =
      typeof secFetchSiteHeader === 'string' ? secFetchSiteHeader.toLowerCase() : undefined;

    if (secFetchSite === 'cross-site') {
      next(new ForbiddenException('Cross-site mutation requests are forbidden'));
      return;
    }

    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string') {
      if (!allowedSet.has(originHeader)) {
        next(new ForbiddenException('Untrusted request origin'));
        return;
      }
      next();
      return;
    }

    const refererHeader = req.headers.referer;
    if (typeof refererHeader === 'string') {
      const refererOrigin = extractOrigin(refererHeader);
      if (!refererOrigin || !allowedSet.has(refererOrigin)) {
        next(new ForbiddenException('Untrusted request referer'));
        return;
      }
      next();
      return;
    }

    const hasCookie =
      typeof req.headers.cookie === 'string' && req.headers.cookie.trim().length > 0;
    if (hasCookie && secFetchSite !== 'same-origin') {
      next(
        new ForbiddenException(
          'Origin or Referer header is required for cookie-authenticated mutations',
        ),
      );
      return;
    }

    next();
  };
}
