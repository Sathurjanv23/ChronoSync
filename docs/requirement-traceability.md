# ChronoSync — Requirement Traceability Matrix

> [!NOTE]
> **Authoritative Requirements Source:** Traced directly against the complete 4-page **Neirah Tech Solution SE-10 Attendance and Timesheet Reconciliation** candidate assessment (Sections 1–12), alongside the repository specification.

## Status Legend

- `PASS` — Implemented and verified by executed automated tests and/or observed command output.
- `PARTIAL` — Core functionality verified, with a documented scope/verification limitation.
- `DEFERRED DELIVERABLE` — Scheduled for a subsequent stage (Stage 10 documentation/recording or Stage 11 final release).
- `MANUAL VERIFICATION REQUIRED` — Requires candidate manual confirmation outside automated tests.

## 1. Attendance Engine & Live Timer

| Req ID | Requirement | Implementation | Endpoint / Route | Automated Test(s) | Test File | Status | Limitation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ATT-01..02 | Valid clock-in & duplicate sequential rejection (`409`) | `AttendanceService.clockIn`, `acquireEmployeeLock` | `POST /attendance/clock-in` | `ATT-01, ATT-02, ATT-22` | `apps/api/test/attendance.attendance-spec.ts` | `PASS` | — |
| ATT-03 | Concurrent duplicate clock-in (`201` + `409`, 1 row, 1 audit) | `acquireEmployeeLock` + `uq_one_open_session_per_employee` | `POST /attendance/clock-in` | `ATT-03` | `apps/api/test/attendance.attendance-spec.ts` | `PASS` | — |
| ATT-04..09 | Clock-out/break-end while idle, break start/end, open-break clock-out block | `AttendanceService` | `POST /attendance/*` | `ATT-04..09`, `Stage 04 Review` | `apps/api/test/attendance.attendance-spec.ts` | `PASS` | — |
| ATT-10..15 | 450m normal, 240m overnight, multi-break 480m, `null` incomplete, `0m` completed, 16h overdue | `calculateWorkedMinutes`, `calculateProvisionalElapsed` | `POST /attendance/clock-out`, `GET /attendance/history` | `ATT-10..15`, `time-calculations.spec.ts` | `apps/api/src/common/time/time-calculations.spec.ts`, `attendance.attendance-spec.ts` | `PASS` | — |
| ATT-16..24 | Auth/role guards, body injection rejection, concurrent break-start, rollback, backward clock | `RolesGuard`, `EmptyBodyPipe`, `$transaction` | `/attendance/*` | `ATT-16..24`, `Stage 04 Review` | `apps/api/test/attendance.attendance-spec.ts` | `PASS` | — |
| TIMER-01 | Millisecond-accurate live timer (`90s` break, `ON_BREAK` pause, `performance.now()`) | `buildActiveResponse`, `LiveTimer`, `computeLiveTimerSeconds` | `GET /attendance/active`, `/employee` | `Stage 07 Review`, `computeLiveTimerSeconds` | `attendance.attendance-spec.ts`, `apps/web/src/lib/time.test.ts` | `PASS` | — |

## 2. Database Integrity & Concurrency

| Req ID | Requirement | Implementation | Schema / Migration | Automated Test(s) | Test File | Status | Limitation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| DB-01..05 | `timestamptz`, 1 open session/employee, 1 open break/session, duration checks, exclusion constraints | `schema.prisma`, custom SQL migration | `20261223000000_init` | 10 integration tests | `apps/api/test/database-constraints.db-spec.ts` | `PASS` | — |
| DB-06..10 | 1 pending correction/session, immutable `originalStart`/`originalEnd`, append-only `AuditEvent`, delete restrictions, `originalEnd = NULL` recovery | Triggers & FKs in SQL migration | `20261223000000_init` | 10 integration tests | `apps/api/test/database-constraints.db-spec.ts` | `PASS` | — |

## 3. Correction Workflow & Cross-Role Reconciliation

| Req ID | Requirement | Implementation | Endpoint / Route | Automated Test(s) | Test File | Status | Limitation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| COR-01..06 | Own-session submission, `450->480`, duplicate pending block, overlap/break/future validation | `CorrectionsService.createCorrection` | `POST /corrections` | `COR-01..06`, `COR-23`, `COR-25` | `apps/api/test/corrections.corrections-spec.ts` | `PASS` | — |
| COR-07..15 | Scoped queue, cross-team denial, self-review block, `originalEnd = NULL` missing clock-out, reject leaves session intact | `CorrectionsService`, `authorization.policy.ts` | `GET /corrections`, `POST /corrections/:id/approve|reject` | `COR-07..15`, `COR-21`, `COR-22`, `COR-24` | `apps/api/test/corrections.corrections-spec.ts` | `PASS` | — |
| COR-16..28 | Concurrent approvals (`200` + `409`), stale rejection + replacement, audit rollback, sequential snapshots | `CorrectionsService`, `AuditEvent` | `POST /corrections/:id/approve|reject`, `GET /attendance/:id/audit` | `COR-16..28`, `Stage 05 Review` | `apps/api/test/corrections.corrections-spec.ts` | `PASS` | — |
| MGR-08..21 | End-to-end `450->480` cross-role UI reconciliation, `MGR-16` browser conflict recovery, `MGR-21` missing clock-out | `ManagerCorrectionReviewDialog`, `/manager/*`, `/employee/*` | `/manager/corrections`, `/employee/attendance` | `MGR-08..21` | `apps/web/e2e/manager-workspace.spec.ts` | `PASS` | — |

## 4. Security & Authorization

| Req ID | Requirement | Implementation | Endpoint / Middleware | Automated Test(s) | Test File | Status | Limitation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AUTH-01..19 | Generic `401`, JWT `HS256` validation, `HttpOnly` cookie, CSRF/Origin check, rate limit `429`, DTO whitelist, DB role refresh | `AuthService`, `AuthGuard`, `RolesGuard`, `OriginCheckMiddleware`, `LoginRateLimitGuard` | `POST /auth/login|logout`, `GET /auth/me` | `AUTH-01..19` | `apps/api/test/auth.auth-spec.ts`, `authorization.policy.spec.ts` | `PASS` | In-memory rate limiter is single-instance; logout clears cookie only. |
| SEC-DEPS | Dependency vulnerability audit | `package.json`, `package-lock.json` | — | `npm audit`, `npm audit --omit=dev` | `docs/security.md` | `PARTIAL` | 4 high advisories in `prisma@6.19.3` CLI (`@prisma/config`) deferred to Stage 11. |

## 5. Reporting, CSV Export & Responsive UI

| Req ID | Requirement | Implementation | Endpoint / Route | Automated Test(s) | Test File | Status | Limitation |
| --- | --- | --- | --- | --- | --- | --- | --- |
| REP-01..30 | Employee/manager scoping, `teamMembers`, DST/overnight grouping, `null` vs `0`, daily totals, CSV parity & formula escaping | `AttendanceReportingService`, `csv-export.util.ts` | `GET /attendance/history`, `GET /attendance/team`, `GET /attendance/export` | `REP-01..30`, `Stage 06 Review`, `Stage 08 Review`, `csv-export.util.spec.ts` | `apps/api/test/reports.reports-spec.ts`, `csv-export.util.spec.ts` | `PASS` | — |
| WEB-01..20, MGR-01..24 | Employee & manager UI flows, CSV downloads, responsive `320px..1440px` without overflow, 0 `pageerror` | `apps/web/src/app/*` | `/login`, `/employee/*`, `/manager/*` | 8 Playwright test groups (run twice) | `apps/web/e2e/employee-workspace.spec.ts`, `manager-workspace.spec.ts` | `PASS` | — |
| AUTH-UI-01, LAND-01..03 | Public landing page at `/`, shared `ProductShowcaseCarousel`, `/login` redesign, role redirects, `320px..1920px` responsive checks | `apps/web/src/app/page.tsx`, `login/page.tsx`, `product-showcase-carousel.tsx` | `/`, `/login` | 4 Playwright tests (`AUTH-UI-01`, `LAND-01..03`) | `apps/web/e2e/auth-redesign.spec.ts`, `landing-page.spec.ts` | `PASS` | — |
| DATE-01..02 | Date-range `min` constraint, auto-clearing invalid `To`, blocked invalid queries/CSV, `Clear filters`, backend `400` rejection | `date-range.ts`, `use-date-range-filter.ts`, `date-range-filter-inputs.tsx`, all 6 filter pages | `/employee/attendance`, `/employee/reports`, `/manager/*` | 3 Web unit tests + 2 Playwright tests (`DATE-01..02`) | `apps/web/src/lib/date-range.test.ts`, `apps/web/e2e/date-range-validation.spec.ts` | `PASS` | — |
| SIDEBAR-01 | Fixed desktop sidebar during scroll, non-overlap, short-viewport nav scroll, mobile drawer & logout | `apps/web/src/components/layout/app-shell.tsx` | `/employee/*`, `/manager/*` | 1 Playwright test (`SIDEBAR-01`) | `apps/web/e2e/sidebar-scroll.spec.ts` | `PASS` | Verified in GitHub Actions CI (`local Docker Engine unavailable`). |

## 6. Deliverables & Submission Checklist

| Req ID | Deliverable | Location | Status | Notes |
| --- | --- | --- | --- | --- |
| DEL-01 | Git repository, migrations, seed fixtures, ERD, permission matrix, API docs, AI disclosure | `README.md`, `docs/architecture.md`, `docs/api.md`, `apps/api/prisma/` | `PASS` | — |
| DEL-02 | Requirement traceability & test evidence | `docs/requirement-traceability.md`, `docs/test-evidence.md` | `PASS` | Finalized in Stage 09. |
| DEL-03 | Demo script & 3–5 minute screen recording | `docs/demo-script.md` (planned) | `DEFERRED DELIVERABLE` | Deferred to Stage 10 (SE-10 §10); no recording exists yet. |
| DEL-04 | Original SE-10 PDF compliance cross-check | SE-10 Assessment (§1–§12) | `PASS` | All 4 pages reviewed; functional, security, DB, and test criteria verified. |

## 7. Original SE-10 Assessment Section Cross-Check

| SE-10 Section | Requirement Summary | Verification | Status |
| --- | --- | --- | --- |
| §2.1 & §3.01 | UTC server clock, chosen local timezone display, active state & elapsed timer | `attendance.attendance-spec.ts`, `LiveTimer`, `employee-workspace.spec.ts` | `PASS` |
| §2.2 & §3.02–03 | Single open session/break, non-overlapping breaks, net minutes, overnight policy, null incomplete | `database-constraints.db-spec.ts`, `time-calculations.spec.ts`, `attendance.attendance-spec.ts` | `PASS` |
| §2.3 & §3.04 | Correction submission, manager before/after review, approval/rejection, immutable originals, audit | `corrections.corrections-spec.ts`, `manager-workspace.spec.ts` | `PASS` |
| §2.4 & §3.05 | Employee history, manager dashboard, date/status filters, matching CSV export | `reports.reports-spec.ts`, `employee-workspace.spec.ts`, `manager-workspace.spec.ts` | `PASS` |
| §5 | Seeded `450m` (`09:00–17:00` w/ `30m` break), `240m` (`22:00–02:00`), missing clock-out, reset | `apps/api/prisma/seed.ts`, `reset.ts`, `seed-e2e.ts` | `PASS` |
| §6 & §7 | Concurrent clock-in, break-end without start, duplicate approval, API + UI authorization, DB before/after | `attendance.attendance-spec.ts`, `corrections.corrections-spec.ts`, `manager-workspace.spec.ts` | `PASS` |
| §8 | Structured test evidence (ID, preconditions, action, expected, actual, pass/fail, commands) | `docs/test-evidence.md` | `PASS` |
| §10 | Setup docs, ERD, permission matrix, API docs, migrations, traceability, 3–5 min video | `README.md`, `docs/*.md` (video deferred to Stage 10) | `DEFERRED DELIVERABLE` (video) |
| §12 | AI assistance disclosure, no secrets, explainable architecture | `README.md`, `.gitignore` | `PASS` |
