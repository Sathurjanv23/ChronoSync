# ChronoSync

Employee attendance, break tracking, correction workflow, and reporting modular monolith.

## Tech Stack

- **Web**: Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui
- **API**: NestJS, TypeScript, Prisma (Stage 02), PostgreSQL
- **Tooling**: npm workspaces, ESLint, Prettier, GitHub Actions

## Prerequisites

- Node.js 24 LTS (`>=24.0.0`)
- npm (`>=10.0.0`)
- Docker Desktop / PostgreSQL (for database stages)

## Quickstart

```powershell
# 1. Copy environment template
Copy-Item .env.example .env

# 2. Start PostgreSQL via Docker Compose
docker compose up -d --wait

# 3. Install dependencies from lockfile
npm ci

# 4. Generate Prisma client, deploy migrations, and seed demo fixtures
npm run prisma:generate --workspace=apps/api
npm run db:migrate
npm run db:seed

# 5. Run development servers (API on :4000, Web on :3000)
npm run dev
```

## Available Root Scripts

- `npm run dev` — Run `apps/api` and `apps/web` concurrently
- `npm run dev:api` — Run NestJS API in watch mode
- `npm run dev:web` — Run Next.js web app in dev mode
- `npm run lint` — Run ESLint across all workspaces
- `npm run typecheck` — Run TypeScript typechecking (`tsc --noEmit`) across all workspaces
- `npm run build` — Build `apps/api` and `apps/web`
- `npm run test` — Run unit tests across workspaces (`apps/api` unit + auth policy tests, `apps/web` time utility unit tests)
- `npm run test:e2e` — Run Playwright real-browser E2E tests (`WEB-01`..`WEB-20` and `MGR-01`..`MGR-24`) against `apps/web`, `apps/api`, and `chronosync_test`
- `npm run test:db` — Run PostgreSQL constraint integration tests against `TEST_DATABASE_URL` (`chronosync_test`)
- `npm run test:auth` — Run authentication & request-security Supertest integration tests (`AUTH-01`..`AUTH-19`) against `chronosync_test`
- `npm run test:attendance` — Run transactional attendance Supertest integration tests (`ATT-01`..`ATT-24`) against `chronosync_test`
- `npm run test:corrections` — Run auditable correction & reconciliation Supertest integration tests (`COR-01`..`COR-28`) against `chronosync_test`
- `npm run test:reports` — Run timezone-aware reporting & CSV export Supertest integration tests (`REP-01`..`REP-30`) against `chronosync_test`
- `npm run db:migrate` — Deploy Prisma migrations (`prisma migrate deploy`)
- `npm run db:seed` — Seed deterministic demo fixtures (skips if teams already exist)
- `npm run db:reset` — Truncate and re-seed local demo/test database (blocked when `NODE_ENV=production` or on non-local/non-demo DBs)
- `npm run format:check` — Verify Prettier formatting

## Demo Credentials (Fictional)

Password for all demo accounts: `DemoPass123!`

- **Engineering Manager:** `nadia.manager@chronosync.demo`
- **Engineering Employees:** `kasun.emp@chronosync.demo`, `amaya.emp@chronosync.demo`, `dinesh.idle@chronosync.demo` (idle)
- **Operations Manager:** `rohan.manager@chronosync.demo`
- **Operations Employees:** `tharindu.emp@chronosync.demo`, `sajini.emp@chronosync.demo`

## Architecture & Documentation

- See [docs/architecture.md](docs/architecture.md) for the ERD, PostgreSQL constraints, permission matrix, locking strategy, timezone policy, frontend architecture, and demo fixtures.
- See [docs/api.md](docs/api.md) for authentication endpoints, cookie/JWT configuration, and local `curl`/Swagger testing.
- See [docs/security.md](docs/security.md) for dependency audit findings (`prisma@6.19.3`) and request-security controls.
- Stage 07 implements the Employee Workspace (`/login`, `/employee`, `/employee/attendance`, `/employee/corrections`, `/employee/reports`).
- Stage 08 implements the Manager Workspace (`/manager`, `/manager/attendance`, `/manager/corrections`, `/manager/reports`) including team attendance filtering, historical correction review/approval/rejection, audit timeline inspection, team CSV export, and end-to-end 450-to-480-minute cross-role reconciliation.

### Frontend Setup & Playwright E2E

- **API Connection Strategy:** The Next.js App Router frontend (`http://localhost:3000`) sends direct credentialed `fetch` requests (`credentials: 'include'`) to `NEXT_PUBLIC_API_URL` (`http://localhost:4000`). Use `localhost` consistently (avoid mixing `localhost` and `127.0.0.1`) so `HttpOnly` `SameSite=Lax` cookies and `OriginCheckMiddleware` work identically.
- **Run Playwright E2E:** Ensure Docker PostgreSQL is running and `npm run build` has been executed, then run `npm run test:e2e` (resets and seeds `chronosync_test` automatically via `apps/web/e2e/global-setup.ts`).

## AI Assistance Disclosure

AI coding assistance (Antigravity) was used to scaffold the workspace configuration, review dependency advisories, and verify build/lint/test tooling. All architectural decisions, dependency upgrades, and verification outputs were independently reviewed and executed by the candidate.
