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
- **Final-release reassessment:** Before tagging the final release (`dev` → `main` in Stage 11), re-run `npm audit` and `npm audit --omit=dev` to check whether a patched Prisma 6.x/7.x release or verified upgrade resolves `GHSA-ggr8-5vv4-36mx` and `GHSA-7589-6fvf-x4pw`.
