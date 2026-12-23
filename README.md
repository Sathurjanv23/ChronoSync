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
