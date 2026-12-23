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

# 2. Install dependencies from lockfile
npm ci

# 3. Run development servers (API on :4000, Web on :3000)
npm run dev
```

## Available Root Scripts

- `npm run dev` — Run `apps/api` and `apps/web` concurrently
- `npm run dev:api` — Run NestJS API in watch mode
- `npm run dev:web` — Run Next.js web app in dev mode
- `npm run lint` — Run ESLint across all workspaces
- `npm run typecheck` — Run TypeScript typechecking (`tsc --noEmit`) across all workspaces
- `npm run build` — Build `apps/api` and `apps/web`
- `npm run test` — Run unit tests across workspaces
- `npm run format:check` — Verify Prettier formatting

## Project Structure

```text
apps/
  api/   # NestJS backend
  web/   # Next.js App Router frontend
```

## Stage 01 Placeholders & Deferred Scope

- `db:migrate`, `db:seed`, `db:reset`, Docker Compose, and PostgreSQL integration are deferred to **Stage 02 — Database**.
- `apps/web` `test` script is a Stage 01 placeholder; frontend and E2E tests (Playwright) are deferred to **Stage 07–09**.

## AI Assistance Disclosure

AI coding assistance (Antigravity) was used to scaffold the workspace configuration, review dependency advisories, and verify build/lint/test tooling. All architectural decisions, dependency upgrades, and verification outputs were independently reviewed and executed by the candidate.
