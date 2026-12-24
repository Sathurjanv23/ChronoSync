# ChronoSync

**Every minute accounted for.** — Full-stack employee attendance, break tracking, auditable timesheet correction, and team reporting modular monolith.

## Overview

Remote teams need reliable attendance tracking that prevents duplicate or overlapping shifts, calculates net working time after breaks, handles overnight shifts and missing clock-outs without fabricating zero-hour records, and provides an auditable manager review workflow.

ChronoSync implements:
- **Employee Workspace (`/employee`):** Live server-synchronized timer (`IDLE` / `WORKING` / `ON_BREAK`), clock-in/out and break controls, filterable attendance history, chronological audit timeline, correction requests, and filtered CSV export.
- **Manager Workspace (`/manager`):** Team overview with full-dataset summary totals, team attendance filtering, side-by-side correction review (`Original` vs `Before` vs `Proposed`), transactional approval/rejection with required review notes, missing-clock-out reconciliation, and team CSV export.

## Technology Stack & Tested Versions

- **Runtime & Tooling:** Node.js `v24.18.0` (`>=24.0.0`), npm `11.16.0` (`>=10.0.0`), TypeScript `5.8.3`, ESLint `9.39.5`, Prettier `3.5.3`
- **Frontend (`apps/web`):** Next.js `16.5.3` (App Router), React `19.3.1`, Tailwind CSS `4.3.5`, TanStack Query `5.108.9`, React Hook Form `7.94.0`, Zod `4.6.7`, Luxon `3.7.2`, Lucide React `0.511.0`
- **Backend (`apps/api`):** NestJS `12.7.6`, Prisma `6.19.3`, PostgreSQL `16-alpine` (Docker `29.6.2`), `bcryptjs` `3.0.3`, Luxon `3.7.2`, `helmet` `9.0.0`
- **Testing:** Jest + Supertest (`apps/api`), `node --test` (`apps/web`), Playwright `1.66.1` (`apps/web/e2e`)

## Repository Structure

```text
apps/
  api/                  # NestJS modular monolith (auth, attendance, corrections, reporting, Prisma)
    prisma/             # schema.prisma, SQL migrations, seed.ts, reset.ts, seed-e2e.ts
    src/                # Modules, guards, services, DTOs, time calculation utilities
    test/               # Jest + Supertest PostgreSQL integration suites
  web/                  # Next.js App Router frontend
    src/                # Pages (/, /login, /employee/*, /manager/*), hooks, UI primitives, API client
    e2e/                # Playwright real-browser acceptance tests (SIDEBAR-01, DATE-01..02, LAND-01..03, AUTH-UI-01, WEB-01..20, MGR-01..24)
docker/postgres/        # Local PostgreSQL database initialization script
docs/                   # Technical architecture, ERD, API, security, traceability, test evidence, demo script
```

## Prerequisites

- Node.js `>=24.0.0` and npm `>=10.0.0`
- Docker Desktop (or local PostgreSQL 16)

## Initial Setup (Fresh Clone)

```powershell
# 1. Copy environment template and set a strong random JWT_SECRET (>=32 chars)
Copy-Item .env.example .env

# 2. Start PostgreSQL via Docker Compose (binds 127.0.0.1:5432; creates chronosync & chronosync_test)
docker compose up -d --wait

# 3. Install dependencies strictly from package-lock.json
npm ci

# 4. Generate Prisma client, deploy migrations, and seed fictional demo fixtures
npm run prisma:generate --workspace=apps/api
npm run db:migrate
npm run db:seed
```

> [!NOTE]
> All environment variables are documented in [.env.example](.env.example). Keep `localhost` consistent between `CORS_ORIGIN=http://localhost:3000` and `NEXT_PUBLIC_API_URL=http://localhost:4000` so `HttpOnly` `SameSite=Lax` cookies and CSRF origin checks succeed. Never commit `.env` or real secrets.

## Normal Startup & URLs

```powershell
# Start both NestJS API (:4000) and Next.js Web (:3000)
npm run dev
```

- **Web Application:** `http://localhost:3000` (`/`, `/login`, `/employee`, `/manager`)
- **API Health Endpoint:** `http://localhost:4000/health`
- **Swagger / OpenAPI (dev only):** `http://localhost:4000/api/docs` (when `SWAGGER_ENABLED=true`)

## Destructive Database Reset (Local Demo/Test Only)

> [!WARNING]
> `npm run db:reset` **truncates all tables** and re-seeds the target database. It refuses to run when `NODE_ENV=production` or against non-local hosts / non-demo database names.

```powershell
npm run db:reset
```

## Fictional Demo Credentials

Password for all seeded local accounts: `DemoPass123!`

| Role | Team | Email | Notes |
| --- | --- | --- | --- |
| `MANAGER` | Engineering | `nadia.manager@chronosync.demo` | Reviews Engineering corrections & reports |
| `EMPLOYEE` | Engineering | `kasun.emp@chronosync.demo` | Has `450m` (`2026-12-15`) + `PENDING` correction & `APPROVED` (`2026-12-14`) |
| `EMPLOYEE` | Engineering | `amaya.emp@chronosync.demo` | Has overnight `22:00–02:00` (`240m`) session |
| `EMPLOYEE` | Engineering | `dinesh.idle@chronosync.demo` | Dedicated `IDLE` account for live clock-in demo |
| `MANAGER` | Operations | `rohan.manager@chronosync.demo` | Reviews Operations corrections & reports |
| `EMPLOYEE` | Operations | `tharindu.emp@chronosync.demo` | Has incomplete missing-clock-out (`2026-12-14`) & `REJECTED` (`2026-12-13`) |
| `EMPLOYEE` | Operations | `sajini.emp@chronosync.demo` | Has multi-break (`15m + 45m` = `480m`) session |

## Verification & Test Commands

Integration and E2E suites target the isolated `chronosync_test` database (`TEST_DATABASE_URL`) and never modify the development database.

```powershell
npm run format:check       # Prettier formatting check
npm run lint               # ESLint across apps/api and apps/web
npm run typecheck          # TypeScript tsc --noEmit across workspaces
npm run build              # NestJS + Next.js production build
npm run test               # Unit tests (apps/api: 15/15, apps/web: 7/7)
npm run test:db            # PostgreSQL constraints & triggers (10/10)
npm run test:auth          # Auth, JWT, cookies, CSRF, rate limiting (11/11)
npm run test:attendance    # Transactional attendance & concurrency (11/11)
npm run test:corrections   # Corrections, locking, stale & rollback (7/7)
npm run test:reports       # Reporting, daily totals, CSV & teamMembers (6/6)
npm run test:e2e           # Playwright real-browser suite (15/15 tests; run after npm run build)
```

- **Latest Verified Baseline:** `82` automated tests/test groups passing (`15 + 7 + 10 + 11 + 11 + 7 + 6 + 15`). See [docs/test-evidence.md](docs/test-evidence.md).

## Technical Documentation

- [docs/architecture.md](docs/architecture.md) — System architecture, state machines, locking, timezone & calculation examples
- [docs/erd.md](docs/erd.md) — Entity Relationship Diagram and PostgreSQL vs. service-enforced invariants
- [docs/permission-matrix.md](docs/permission-matrix.md) — Role and team-scoped authorization matrix
- [docs/api.md](docs/api.md) — Endpoint contracts, DTO examples, cookie/CSRF rules, and error codes
- [docs/security.md](docs/security.md) — Security controls, CSV formula mitigation, and dependency advisories
- [docs/requirement-traceability.md](docs/requirement-traceability.md) — Traceability matrix against SE-10 assessment (§§1–12)
- [docs/test-evidence.md](docs/test-evidence.md) — Test results, concurrency proofs, and fresh DB migration evidence
- [docs/demo-script.md](docs/demo-script.md) — 4m 30s demonstration script and recording checklist
- [docs/submission-checklist.md](docs/submission-checklist.md) — Submission deliverable checklist

## Security & Known Limitations

- **Dependency Advisories:** `npm audit` and `npm audit --omit=dev` currently exit `1` due to 4 high-severity advisories in `prisma@6.19.3` CLI (`@prisma/config` -> `deepmerge-ts`, `effect`), reassessed in Stage 11 with no non-breaking patch available and documented in [docs/security.md](docs/security.md). ChronoSync is **not** claimed to be vulnerability-free.
- **Session & Rate-Limit Scope:** Logout clears the browser `HttpOnly` cookie without a server-side token revocation list; `LoginRateLimitGuard` uses per-process in-memory buckets (suitable for single-instance deployment).
- **Reporting Scope:** `/employee/reports` shows page-scoped summary cards (full filtered records are exported via CSV); separate `/attendance/team` and `/attendance/export` calls reflect any intervening mutations.
- **16-Hour Threshold:** `MISSING_CLOCKOUT_HOURS=16` is an application design assumption to flag overdue open sessions and allow missing-clock-out correction recovery without fabricating clock-outs.

## AI Assistance Disclosure

AI coding assistance (Antigravity) was used to assist with planning, scaffolding, implementation, debugging, test authoring, and documentation. All generated code, database migrations, security controls, and test evidence were reviewed, executed, and verified by the candidate, who takes full responsibility for understanding and explaining the entire implementation.
