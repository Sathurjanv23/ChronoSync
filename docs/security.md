# Dependency Security & Audit Findings

This document records the known dependency audit findings observed during Stage 02 (`feat/database`) and the engineering rationale for our current dependency posture. **The application is not claimed to be vulnerability-free** while these advisories remain open in the lockfile.

## Summary of Remaining Audit Findings (`prisma@6.19.3`)

Both `npm audit` and `npm audit --omit=dev` exit with code `1` and report **4 high-severity vulnerabilities** rooted in the Prisma CLI configuration package (`@prisma/config@6.19.3`):

| Advisory ID | Package & Vulnerable Range | Installed Version | Severity | Description |
| --- | --- | --- | --- | --- |
| `GHSA-ggr8-5vv4-36mx` | `deepmerge-ts` (`<8.0.0`) | `7.1.5` | High | Stack exhaustion when merging recursive object graphs |
| `GHSA-7589-6fvf-x4pw` | `effect` (`<=3.22.0`) | `3.21.0` | High | ReDoS in `Schema.TemplateLiteral` compiled regex |
| *(Transitive)* | `@prisma/config` (`>=6.13.0-dev.1`) | `6.19.3` | High | Depends on vulnerable `deepmerge-ts` and `effect` |
| *(Transitive)* | `prisma` (`6.13.0-dev.1 - 7.10.0`) | `6.19.3` | High | Depends on `@prisma/config@6.19.3` |

## Dependency Paths & Why `npm audit --omit=dev` Reports Them

Verified via `npm explain prisma`, `npm explain @prisma/config`, `npm explain deepmerge-ts`, and `npm explain effect`:

1. `apps/api` declares `prisma@6.19.3` in `devDependencies` and `@prisma/client@6.19.3` in `dependencies`.
2. `@prisma/client@6.19.3` declares `peerOptional: { "prisma": "*" }`. Because `prisma` is installed in the workspace, npm includes `prisma@6.19.3` and its transitive tree (`@prisma/config@6.19.3` → `deepmerge-ts@7.1.5`, `effect@3.21.0`) in both full and `--omit=dev` audit graphs.

## Runtime Reachability & Verification Limitations

- **Current understanding:** `@prisma/config`, `deepmerge-ts`, and `effect` are used by the `prisma` CLI (`prisma generate`, `prisma migrate`, `prisma validate`), not by `@prisma/client` query execution in the NestJS API runtime.
- **Verification limitation:** Static dependency-tree inspection (`npm explain`) confirms `@prisma/client` does not declare a runtime dependency on `@prisma/config`, `deepmerge-ts`, or `effect`, though full dynamic call-graph tracing across all transitive modules was not performed.

## Rationale for Retaining `prisma@6.19.3`

- **Prisma 7 (`7.10.1`, `prev` dist-tag):** `@prisma/config@7.10.1` updates `deepmerge-ts` to `8.0.2`, but **still pins `effect@3.20.0`** (`<=3.22.0`), so upgrading to Prisma 7.10.1 does not eliminate `GHSA-7589-6fvf-x4pw` while introducing breaking Prisma 7 changes (`prisma.config.ts`, mandatory driver adapters, custom client output paths).
- **Prisma 8 (`8.0.1`):** `npm audit fix --force` recommends jumping to `prisma@8.0.1` (a major breaking release) without verifying NestJS/ESM/migration compatibility. We avoided unverified major upgrades and avoided `overrides` that could break Prisma CLI internals.

## Mitigations & Final-Release Reassessment

- **Mitigations:**
  - `prisma` CLI is only executed in developer/CI environments against trusted local configuration (`schema.prisma`), never on untrusted user input.
  - PostgreSQL is bound to `127.0.0.1:5432` in local Docker Compose.
- **Final-release reassessment (Stage 11, 2026-12-23):** Re-verified via `npm audit`, `npm audit --omit=dev`, `npm ls`, `npm explain`, and `npm view prisma dist-tags --json`. `prisma@6.19.3` remains the latest 6.x release; `prisma@7.10.1` (`prev`) still depends on `effect@3.20.0` (`<=3.22.0`); and `prisma@8.0.1` (`latest`) is a major breaking release. No safe non-breaking remediation exists without major-version migration or unverified overrides. The 4 CLI-scoped high-severity advisories remain open and disclosed as a release risk; the application is not claimed to be vulnerability-free.

## Authentication & Request Security Controls (Stage 03)

- **Password & Timing:** `bcryptjs` hashes; dummy hash comparison on unknown emails; identical `401 Invalid email or password` response.
- **JWT & Cookies:** `HS256` signed JWT (`sub`, `iss`, `aud`, `exp`) in `HttpOnly`, `SameSite=Lax` (configurable), `Secure` in production, `Path=/` cookie. Startup validation rejects `COOKIE_SAMESITE=none` without `COOKIE_SECURE=true`. Logout clears the cookie only (no server-side revocation list).
- **Validation & Headers:** Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`), `helmet()`, `100kb` JSON/URL-encoded body limit.
- **CORS & CSRF Origin Policy:** Credentialed CORS restricted to `CORS_ORIGIN` (wildcards rejected at startup). `OriginCheckMiddleware` rejects `Sec-Fetch-Site: cross-site`, `Origin: null`, and untrusted `Origin`/`Referer` on all `POST`/`PUT`/`PATCH`/`DELETE` requests with `403`. Cookie-authenticated mutations with both `Origin` and `Referer` absent are also rejected (`403`) unless `Sec-Fetch-Site: same-origin` is present; non-browser CLI tools (e.g., `curl`) testing cookie-authenticated mutations must send `-H "Origin: http://localhost:3000"`.
- **Rate Limiting:** `LoginRateLimitGuard` limits `POST /auth/login` to `LOGIN_RATE_LIMIT_MAX` (default `10`) requests per `LOGIN_RATE_LIMIT_TTL_MS` (default `60000` ms) keyed by socket-derived `req.ip` (ignores spoofed `X-Forwarded-For`), returns `429` + `Retry-After`, and prunes expired entries (bounded at `10,000` buckets).
- **Known Limitations:** In-memory login rate limiter is per-process (suitable for single-instance modular monolith; Redis would be needed for multi-instance horizontal scaling). Stateless logout does not invalidate an intercepted token before `exp`.

## Authentication Requirement-to-Test Mapping (`AUTH-01` .. `AUTH-19`)

- `AUTH-01`..`AUTH-11`, `AUTH-15`..`AUTH-19`: Covered by Supertest + PostgreSQL integration tests in [auth.auth-spec.ts](../apps/api/test/auth.auth-spec.ts).
- `AUTH-12`..`AUTH-14`: Covered by guard and policy unit tests in [authorization.policy.spec.ts](../apps/api/src/auth/authorization.policy.spec.ts) (business endpoint integration tests deferred to Stage 04–06).

## CSV Formula Injection Mitigation & Limitations (Stage 06)

- `sanitizeCsvText` prefixes `'` when text cells start with `=`, `+`, `-`, `@`, `\t`, `\r`, or leading whitespace/control characters followed by `=`, `+`, `-`, `@`.
- **Limitation:** Prefixing `'` is a widely used defense-in-depth convention for Excel/LibreOffice/Google Sheets, though spreadsheet viewer behavior can vary by client/locale and does not replace avoiding untrusted formula evaluation on the viewer side.
