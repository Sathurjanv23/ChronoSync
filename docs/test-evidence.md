# ChronoSync — Acceptance Test Evidence

## 1. Execution Metadata

- **Execution Date:** 2026-12-23
- **Branch:** `test/acceptance-suite` (branched from `dev` at `d17763b`, with `seed-e2e.ts` isolation hardening)
- **Environment Versions:**
  - Node.js: `v24.18.0`
  - npm: `11.16.0`
  - Docker: `29.6.2` (PostgreSQL `16-alpine`)
  - NestJS: `12.7.6`, Prisma: `6.19.3`, Next.js: `16.5.3`, React: `19.3.1`, Playwright: `1.66.1`
- **Database Isolation:**
  - Integration and E2E suites target `TEST_DATABASE_URL=postgresql://chronosync:chronosync@localhost:5432/chronosync_test?schema=public`.
  - `apps/api/prisma/seed-e2e.ts` rejects `NODE_ENV=production`, non-local hosts, `chronosync` dev DB, and any database other than `chronosync_test`.
  - `apps/web/playwright.config.ts` sets `reuseExistingServer: false`.
- **Fresh Empty Database Migration Verification:**
  - Created temporary empty local database `chronosync_verify_tmp` (`CREATE DATABASE chronosync_verify_tmp`).
  - Applied `20261223100927_init_schema` via `npx --workspace=apps/api prisma migrate deploy` (exit `0`), creating all 7 tables (`Team`, `Employee`, `AttendanceSession`, `Break`, `CorrectionRequest`, `AuditEvent`, `_prisma_migrations`), exclusion constraints (`AttendanceSession_no_overlap_excl`, `Break_no_overlap_excl`), and triggers (`AttendanceSession_original_immutable_trg`, `AuditEvent_append_only_trg`).
  - Seeded `chronosync_verify_tmp` via `npm run db:seed` (exit `0`: `2 teams, 7 accounts, 6 attendance sessions, 3 breaks, 3 corrections, 5 audit events`), then cleanly dropped `chronosync_verify_tmp` (`DROP DATABASE`, exit `0`).
  - Integration and E2E suites target `TEST_DATABASE_URL=postgresql://chronosync:chronosync@localhost:5432/chronosync_test?schema=public`.
  - `apps/api/prisma/seed-e2e.ts` rejects `NODE_ENV=production`, non-local hosts, `chronosync` dev DB, and any database other than `chronosync_test`.
  - `apps/web/playwright.config.ts` sets `reuseExistingServer: false`.

## 2. Verification Commands & Actual Results

| Command | Exit Code | Actual Result |
| --- | --- | --- |
| `npm ci` | `0` | Clean install (`889` packages) |
| `npm run prisma:generate --workspace=apps/api` | `0` | Generated Prisma Client `v6.19.3` |
| `npx --workspace=apps/api prisma validate` | `0` | Schema valid (with `DATABASE_URL` set) |
| `npx --workspace=apps/api prisma migrate deploy` | `0` | `chronosync_test` up to date (`1` migration) |
| `npm run format:check` | `0` | Prettier check passed |
| `npm run lint` | `0` | ESLint passed (`apps/api` + `apps/web`) |
| `npm run typecheck` | `0` | `tsc --noEmit` passed (`apps/api` + `apps/web`) |
| `npm run build` | `0` | `nest build` + `next build` (`12` routes) passed |
| `npm run test` | `0` | `apps/api`: `4` suites, `15/15` passed; `apps/web`: `4/4` passed |
| `npm run test:db` | `0` | `10/10` PostgreSQL constraint tests passed |
| `npm run test:auth` | `0` | `11/11` authentication & security tests passed |
| `npm run test:attendance` | `0` | `11/11` transactional attendance tests passed |
| `npm run test:corrections` | `0` | `7/7` correction & audit tests passed |
| `npm run test:reports` | `0` | `6/6` reporting & CSV export tests passed |
| `npm run test:e2e` (Run 1) | `0` | `8/8` Playwright test groups passed (`1.2m`) |
| `npm run test:e2e` (Run 2) | `0` | `8/8` Playwright test groups passed (`1.2m`) |
| `npm audit` | `1` | `4` high advisories in `prisma@6.19.3` CLI (`@prisma/config`) |
| `npm audit --omit=dev` | `1` | Same `4` advisories via `peerOptional` `prisma` |
| `git diff --check` | `0` | No whitespace/conflict-marker issues |

**Baseline Automated Test Total:** `15 + 4 + 10 + 11 + 11 + 7 + 6 + 8 = 72` automated tests/test groups (`100%` passing).

> [!NOTE]
> **Post-Release `v1.0.1` Date-Range Validation Addendum (`fix/date-range-validation`):** Added `3` web unit tests (`apps/web/src/lib/date-range.test.ts`, `7/7` web unit tests total) and `2` Playwright tests (`DATE-01..02`, `14/14` Playwright tests total) verifying `min={from}` calendar constraints, automatic invalid `To` clearing, blocked frontend requests/CSV exports, and `Clear filters` across all 6 filter views (`81` total).
>
> **Post-Release `v1.0.2` Fixed Desktop Sidebar Addendum (`fix/dashboard-sidebar-scroll`):** Fixed `AppShell` desktop `<aside>` positioning (`lg:fixed lg:inset-y-0 lg:left-0 lg:z-30` with `lg:pl-64` on the main column) so `overflow-x: hidden` on `html, body` no longer breaks sidebar pinning during vertical scroll, and added `SIDEBAR-01` (`apps/web/e2e/sidebar-scroll.spec.ts`, `15/15` Playwright tests total). Verified via GitHub Actions CI (`82/82`: `15 + 7 + 10 + 11 + 11 + 7 + 6 + 15 = 82`). Historical `v1.0.0` (`76`) and Stage 09 (`72`) baselines remain preserved above.

## 3. Mandatory Failure & Concurrency Scenarios

### Scenario A — Concurrent Duplicate Clock-In (`ATT-03`)
- **Preconditions:** Employee `emp1` is `IDLE` (`0` open `AttendanceSession` rows, `0` `AuditEvent` rows).
- **Action:** Two concurrent `POST /attendance/clock-in` requests (`Promise.all`) with `emp1` cookie and trusted `Origin`.
- **Expected:** Under `acquireEmployeeLock` + `uq_one_open_session_per_employee`, one succeeds (`201`) and one fails (`409 ACTIVE_SESSION_EXISTS`).
- **Actual Result (`PASS`):** Sorted statuses `[201, 409]`; persisted DB state verified `1` `AttendanceSession` row and `1` `AuditEvent` row.

### Scenario B — Break-End Without Break-Start (`ATT-04, ATT-05, ATT-07` & `Stage 04 Review`)
- **Preconditions:** Tested across all three failure states:
  1. `IDLE` (`0` open `AttendanceSession`, `0` `Break` rows).
  2. `WORKING` active session with no break started (`1` open `AttendanceSession`, `0` `Break` rows, `1` `CLOCK_IN` `AuditEvent`).
  3. `WORKING` active session after a prior break was already closed.
- **Action:** `POST /attendance/break-end` with `{}` body.
- **Expected:** Rejected with `409` (`NO_ACTIVE_SESSION` when idle; `NO_ACTIVE_BREAK` when working without an open break); no `Break` or extra `AuditEvent` row created.
- **Actual Result (`PASS`):** HTTP `409` with `code: 'NO_ACTIVE_SESSION'` (idle) and `code: 'NO_ACTIVE_BREAK'` (both `WORKING` cases); persisted DB assertions confirmed `Break` count `0` and `AuditEvent` count `1` on the active session without break.

### Scenario C — Concurrent Duplicate Correction Approval (`COR-16` & `MGR-16`)
- **Preconditions:** Pending `CorrectionRequest` on `450`-minute session (`version = 1`, `currentEnd = 17:00`).
- **Action:**
  - Backend (`COR-16`): Two concurrent `POST /corrections/:id/approve` requests (`Promise.all`).
  - Browser (`MGR-16`): Manager A opens review dialog; Manager B approves in independent context (`200`); Manager A clicks `Confirm Approval`.
- **Expected:** One `200`, one `409 CORRECTION_ALREADY_REVIEWED`; `1` `CORRECTION_APPROVED` audit event; UI displays conflict alert and disables review actions.
- **Actual Result (`PASS`):** Backend returned `[200, 409]` with `1` `CORRECTION_APPROVED` audit event; Playwright `MGR-16` observed the `already been reviewed` alert, refreshed `Concurrent approval from session 2` note, and removed `Approve`/`Reject` buttons.

## 4. End-to-End 450-to-480 Reconciliation (`MGR-08`..`MGR-20`)

- **Preconditions:** `amaya.emp@chronosync.demo` has `2026-12-11` (`09:00–17:00` minus `12:00–12:30` break = `450` min / `7h 30m`).
- **Action:** Employee submits `17:00 -> 17:30` correction; `nadia.manager@chronosync.demo` approves in an independent browser context.
- **Actual Result (`PASS`):**
  - Manager overview/report updates to `8h` (`480 minutes`); team CSV contains `480` (sum verified `480`).
  - Original `17:00` remains preserved (`Out: 2026-12-11 17:00`), effective becomes `Out: 2026-12-11 17:30`, `Correction Approved` audit event recorded, and employee self-export CSV contains `480`.

## 5. Known Limitations & Deferred Items

- Four high-severity `prisma@6.19.3` CLI advisories remain documented in [security.md](security.md) (reassessment in Stage 11).
- `docs/demo-script.md` and 3–5 minute screen recording are deferred to Stage 10.
