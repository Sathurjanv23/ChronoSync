# ChronoSync Architecture

> See [erd.md](erd.md) for the full Entity Relationship Diagram and [permission-matrix.md](permission-matrix.md) for endpoint authorization rules.

## System Overview

```mermaid
flowchart LR
  Browser["Next.js App Router (apps/web :3000)"] -->|"fetch + credentials: include + Origin"| API["NestJS Modular Monolith (apps/api :4000)"]
  API -->|"Prisma + SELECT FOR UPDATE / RepeatableRead"| PG[("PostgreSQL 16")]
```

ChronoSync is a locally runnable modular monolith:
- **Frontend (`apps/web`):** Next.js 16 App Router, TypeScript, Tailwind CSS, TanStack Query (`staleTime: 0`), React Hook Form + Zod, Luxon, and Playwright.
- **Backend (`apps/api`):** NestJS 12 (`AuthModule`, `AttendanceModule`, `CorrectionsModule`, `PrismaModule`, `ClockModule`), Prisma 6.19.3, `bcryptjs`, JWT (`HS256` in `HttpOnly` cookies), `helmet`, and `OriginCheckMiddleware`.
- **Database (`PostgreSQL 16`):** UTC `TIMESTAMPTZ(3)` columns, partial unique indexes, `btree_gist` exclusion constraints, and immutability/append-only triggers.

## Attendance & Correction State Machines

```mermaid
stateDiagram-v2
  [*] --> IDLE
  IDLE --> WORKING: POST /attendance/clock-in
  WORKING --> ON_BREAK: POST /attendance/break-start
  ON_BREAK --> WORKING: POST /attendance/break-end
  WORKING --> IDLE: POST /attendance/clock-out
```

## Mandatory Database Integrity Constraints

Implemented in [migration.sql](../apps/api/prisma/migrations/20261223100927_init_schema/migration.sql):

| Constraint / Index / Trigger | Table | Purpose |
| --- | --- | --- |
| `AttendanceSession_one_open_per_employee_idx` | `AttendanceSession` | Partial unique index (`WHERE "currentEnd" IS NULL`) allowing at most one open session per employee |
| `Break_one_open_per_session_idx` | `Break` | Partial unique index (`WHERE "end" IS NULL`) allowing at most one open break per session |
| `CorrectionRequest_one_pending_per_session_idx` | `CorrectionRequest` | Partial unique index (`WHERE "status" = 'PENDING'`) allowing at most one pending correction per session |
| `AttendanceSession_no_overlap_excl` | `AttendanceSession` | `btree_gist` exclusion constraint preventing overlapping `[currentStart, currentEnd)` intervals per employee |
| `Break_no_overlap_excl` | `Break` | `btree_gist` exclusion constraint preventing overlapping `[start, end)` intervals per session |
| `AttendanceSession_original_nonnegative_chk` / `_current_nonnegative_chk` | `AttendanceSession` | Nonnegative attendance duration (`end >= start`) |
| `Break_positive_duration_chk` | `Break` | Strictly positive break duration (`end > start`) |
| `CorrectionRequest_proposed_nonnegative_chk` / `_before_nonnegative_chk` | `CorrectionRequest` | Nonnegative correction bounds |
| `CorrectionRequest_no_self_review_chk` | `CorrectionRequest` | Prevents `reviewerId = requesterId` at DB level |
| `CorrectionRequest_review_fields_chk` | `CorrectionRequest` | Ensures `PENDING` has null reviewer/reviewedAt and `APPROVED`/`REJECTED` has non-null reviewer/reviewedAt |
| `AttendanceSession_original_immutable_trg` | `AttendanceSession` | `BEFORE UPDATE` trigger: `originalStart` is immutable; `originalEnd` can only be set once from `NULL` |
| `AuditEvent_append_only_trg` | `AuditEvent` | `BEFORE UPDATE OR DELETE` trigger: enforces append-only audit log |
| `ON DELETE RESTRICT` | All FKs | Preserves attendance, break, correction, and audit history |

## Transaction & Locking Strategy (For Stage 04–05 Services)

- All attendance mutations (`clock-in`, `break-start`, `break-end`, `clock-out`) and correction approvals/rejections will execute inside `prisma.$transaction(...)`.
- Consistent lock order: acquire `SELECT ... FROM "Employee" WHERE id = $1 FOR UPDATE` first (per-employee row lock) before reading/mutating `AttendanceSession`, `Break`, or `CorrectionRequest`, preventing deadlocks and race conditions.
- **Original vs. Effective Timestamps:** Normal `clock-out` initializes both `originalEnd` and `currentEnd` (when `originalEnd` is `NULL`). In contrast, approving a correction for a missing clock-out updates `currentEnd` and `version` **only**, leaving `originalEnd = NULL` to preserve evidence of the missing original clock-out.
- **Stale Correction Protection:** Correction approval checks `version = baseVersion` (optimistic concurrency control) and atomically increments `version`, rejecting stale approvals with HTTP `409 Conflict`.

## Service-Level Invariants (Enforced in Stage 04–05 Services)

The following rules are enforced transactionally inside the NestJS domain services under the per-employee `FOR UPDATE` row lock:
- Validate all existing breaks are closed and enclosed within `[currentStart, currentEnd]` / `[proposedStart, proposedEnd]`.
- Reject `clock-out` while an open break exists.
- Revalidate proposed corrections at approval time (no future timestamps, non-overlapping, enclosed breaks).
- Reject stale (`version !== baseVersion`) or already reviewed correction requests.
- Prevent cross-team access and self-approval (`reviewerId === requesterId`).
- Update correction status, effective timestamps, and `AuditEvent` atomically, mapping constraint/version conflicts to structured HTTP `409`/`400` responses.
- **16-Hour Threshold Policy:** The 16-hour threshold is a configurable project assumption (`MISSING_CLOCKOUT_HOURS=16`) used to flag open sessions as missing-clock-out warnings; the system never fabricates an automatic clock-out or rejects valid long sessions.

## Timezone, Overnight & Working-Minute Calculation Examples

- All database timestamp columns use `TIMESTAMPTZ(3)` storing UTC instants.
- Reporting and UI date grouping use IANA timezone identifiers (default: `Asia/Colombo`, `UTC+05:30`) via Luxon.
- Overnight sessions (e.g., `22:00` to `02:00` next day) are assigned wholly to the local effective `currentStart` date in the chosen reporting timezone.
- Worked minutes are computed as `floor((end - start - sum(break_ms)) / 60000)` (exact milliseconds summed before flooring once).
- Open sessions and missing clock-outs (`currentEnd IS NULL`) have `null` finalized worked minutes (never `0`), distinct from a completed `0`-minute session (`0m`).
- **16-Hour Missing-Clock-Out Policy:** `MISSING_CLOCKOUT_HOURS=16` is an application design assumption (not an explicit assessment requirement) used to flag overdue open sessions and enable missing-clock-out correction eligibility without fabricating clock-outs.

| Example | Scenario | Calculation | Finalized `workedMinutes` |
| --- | --- | --- | --- |
| **A. Normal** | `09:00–17:00` with `12:00–12:30` break | `(480m - 30m) = 450m` | `450` (`7h 30m`) |
| **B. Overnight** | `22:00–02:00` (next day), no breaks | `240m` assigned to start's local date | `240` (`4h`) |
| **C. Missing vs Zero** | Open session (`currentEnd = null`) vs instant clock-out | Open returns `null`; `start === end` returns `0` | `null` vs `0` (`0m`) |
| **D. Approved Correction** | Original `17:00`, approved effective `17:30`, `30m` break | Before `450m` -> After `480m`; original `17:00` preserved | `480` (`8h`) |

## Deterministic Demo Fixtures ([seed.ts](../apps/api/prisma/seed.ts))

- **Teams:** `Engineering` and `Operations`.
- **Accounts (password `DemoPass123!`):** 2 managers (`nadia.manager@chronosync.demo`, `rohan.manager@chronosync.demo`) and 5 employees including `dinesh.idle@chronosync.demo` (idle for live clock-in).
- **Sessions & Corrections:**
  - Normal `09:00–17:00` with `12:00–12:30` break (`450` min) + `PENDING` correction to `17:30` (`480` min).
  - Overnight `22:00–02:00` without breaks (`240` min).
  - Incomplete session (`currentEnd = null`, `originalEnd = null`) from `2026-12-14`.
  - Multi-break session (`09:00–18:00` with `15m` + `45m` breaks = `480` min).
  - `APPROVED` correction preserving `originalStart` (`09:15`) while updating `currentStart` (`09:00`) and `version = 2` with `AuditEvent`.
  - `REJECTED` correction leaving session values intact with `AuditEvent`.

## Known Limitations

- Cross-table validation (ensuring all breaks are enclosed within `[proposedStart, proposedEnd]` and closed before approving a correction, and enforcing the 16-hour missing clock-out threshold) is **not** enforced by PostgreSQL constraints; it will be enforced in the Stage 04–05 NestJS domain services inside per-employee locked transactions.
- `prisma` (`6.19.3`) carries 4 high-severity dev-only advisories in `@prisma/config` (`deepmerge-ts`, `effect`); production runtime (`npm audit --omit=dev`) has `0` vulnerabilities.

## Permission Matrix

| Capability / Endpoint | Public | Employee | Manager | Enforcement |
| --- | --- | --- | --- | --- |
| `GET /health`, `POST /auth/login`, `POST /auth/logout` | Yes | Yes | Yes | `@Public()` (+ `LoginRateLimitGuard` on login) |
| `GET /auth/me` | No (401) | Own profile | Own profile | Global `AuthGuard` + PostgreSQL lookup |
| `/attendance/*` (`clock-in`, `clock-out`, `break-start`, `break-end`, `active`, `history`) *(Stage 04)* | No (401) | Own records | No (403) | `AuthGuard` + `@Roles(Role.EMPLOYEE)` + `user.id` scoping |
| `POST /corrections`, `GET /corrections`, `GET /corrections/:id`, `GET /attendance/:id/audit` *(Stage 05)* | No (401) | Own records | Assigned team records | `AuthGuard` + `assertSelfAccess` / `assertTeamReadAccess` |
| `POST /corrections/:id/approve`, `POST /corrections/:id/reject` *(Stage 05)* | No (401) | No (403) | Assigned team only; cannot self-approve | `RolesGuard` + `assertCanReviewCorrection` |
| `GET /attendance/team` *(Stage 06)* | No (401) | No (403) | Assigned team only | `RolesGuard` + team-scoped `RepeatableRead` query |
| `GET /attendance/export` *(Stage 06)* | No (401) | Own records only | Assigned team only | `RolesGuard(EMPLOYEE, MANAGER)` + `AttendanceReportingService` |

## Attendance State Machine & Rounding Policy (Stage 04)

- **State Machine:** `IDLE` → (`clock-in`) → `WORKING` → (`break-start`) → `ON_BREAK` → (`break-end`) → `WORKING` → (`clock-out`) → `IDLE` (session closed).
- **Session Versioning Contract (`AttendanceSession.version`):**
  - `clock-in` initializes `version = 1`.
  - Every subsequent state-changing mutation (`break-start`, `break-end`, `clock-out`, and Stage 05 `correctionApprove`) atomically increments `version` by `+1`.
  - Stage 05 correction approval checks `version === baseVersion`, ensuring any intervening break or clock mutation invalidates stale correction requests with `409 Conflict`.
- **Minute-Rounding Policy:** Sum exact closed break milliseconds first, subtract from `(currentEnd - currentStart)` milliseconds, and apply `Math.floor(netMs / 60000)`. Individual breaks are never rounded before subtraction.
- **Active vs. Overdue Incomplete Sessions:** Open sessions younger than `MISSING_CLOCKOUT_HOURS` (`16`h) report `status: 'ACTIVE'`; open sessions at or beyond `16`h report `status: 'OVERDUE'` and `missingClockOutWarning: true` on `/attendance/active`. Neither is auto-closed, and both return `workedMinutes: null`.
- **Requirement-to-Test Mapping (`ATT-01` .. `ATT-24`):** Covered by [time-calculations.spec.ts](../apps/api/src/common/time/time-calculations.spec.ts) (pure unit tests) and [attendance.attendance-spec.ts](../apps/api/test/attendance.attendance-spec.ts) (Supertest + PostgreSQL integration tests).

## Correction Lifecycle & Reconciliation Policy (Stage 05)

- **Lifecycle:** `PENDING` → (`approve`) → `APPROVED` (updates `currentStart`/`currentEnd`, increments `version`) or (`reject`) → `REJECTED` (session unchanged; unblocks replacement submission).
- **Eligibility Policy:** Completed sessions (`currentEnd !== null`) and overdue open sessions (`elapsed >= MISSING_CLOCKOUT_HOURS`, default `16`h) are eligible for correction. Ordinary active live shifts (`currentEnd === null && elapsed < 16h`) must be clocked out normally via `/attendance/clock-out` and are rejected with `409 CORRECTION_ATTENDANCE_CONFLICT`.
- **In-Transaction Authorization:** `approve` and `reject` re-read both the target `CorrectionRequest` and the reviewer's persisted `Employee` (`role`, `teamId`) inside the `acquireEmployeeLock` transaction before applying any mutation.
- **Missing-Clock-Out Recovery:** Approving a correction on an overdue open session sets `currentEnd` only and keeps `originalEnd = NULL`, with `AuditEvent.after.missingOriginalClockOutRecovered = true`.
- **Requirement-to-Test Mapping (`COR-01` .. `COR-28`):** Covered by [corrections.corrections-spec.ts](../apps/api/test/corrections.corrections-spec.ts) (Supertest + PostgreSQL integration tests).

## Reporting & CSV Export Policy (Stage 06)

- **Shared Pipeline & Snapshot Consistency:** `GET /attendance/team` and `GET /attendance/export` share `AttendanceReportingService.loadCanonicalReport` inside a `RepeatableRead` transaction so rows, daily aggregates, and summary totals agree. Separate report and export requests reflect any legitimate mutations committed between requests.
- **Incomplete vs. Zero Totals:** Incomplete sessions have `workedMinutes: null`. When all matching sessions are incomplete (`completedCount === 0`), `summary.totalWorkedMinutes` and daily `workedMinutes` are `null` (distinct from a completed `0`-minute total).
- **Requirement-to-Test Mapping (`REP-01` .. `REP-30`):** Covered by [csv-export.util.spec.ts](../apps/api/src/attendance/csv-export.util.spec.ts) and [reports.reports-spec.ts](../apps/api/test/reports.reports-spec.ts).

## Employee Frontend Architecture (Stage 07)

- **API Connection & Cookie/CSRF Strategy:** Direct credentialed `fetch` (`credentials: 'include'`) from `http://localhost:3000` to `NEXT_PUBLIC_API_URL` (`http://localhost:4000`), aligned with `CORS_ORIGIN=http://localhost:3000`, `OriginCheckMiddleware`, and `HttpOnly` `SameSite=Lax` cookies.
- **Routes:** `/login` (public), `/employee` (Overview + live controls), `/employee/attendance` (History + Audit + Correction submission), `/employee/corrections` (Correction list + detail view), `/employee/reports` (Filtered table + server CSV download), and `/manager` (protected Stage 08 entry screen).
- **Server-Synchronized Live Timer:** `LiveTimer` reconstructs live seconds from server-provided `provisionalNetMilliseconds` (`GET /attendance/active`) plus monotonic browser `performance.now()` elapsed delta since synchronization, re-syncing on tab visibility/focus and 30s TanStack Query polling. During `ON_BREAK`, net work time pauses at `provisionalNetMilliseconds` while active break seconds advance from `asOf - activeBreak.start`.
- **Timezone & Correction Submission:** `datetime-local` inputs are converted via Luxon in the user's selected IANA timezone (`DEFAULT_TIMEZONE=Asia/Colombo`) to explicit ISO 8601 strings with offsets (`+05:30`).
- **Known Limitations:** Full Manager Dashboard, Team Reports, and Approval Queue are deferred to Stage 08.
- **Requirement-to-Test Mapping (`WEB-01` .. `WEB-20`):** Covered by real-browser Playwright integration tests in [employee-workspace.spec.ts](../apps/web/e2e/employee-workspace.spec.ts) against `apps/api` and `chronosync_test` (`reuseExistingServer: false`).

## Manager Workspace Architecture (Stage 08)

- **Routes & Role Protection:** `/manager` (Overview), `/manager/attendance` (Team Attendance), `/manager/corrections` (Review Queue), and `/manager/reports` (Daily Totals & CSV Export) are wrapped in `ProtectedRoute` (`allowedRoles={['MANAGER']}`), redirecting `EMPLOYEE` users to `/employee` while backend `RolesGuard` and team-scoping remain authoritative.
- **Summary Semantics & Team Member Filter:** `/manager` and `/manager/reports` display `summary` totals across the full filtered dataset (never calculated from the current page) and clearly distinguish session counts from employee counts. `GET /attendance/team` includes `teamMembers` (`{ id, name }[]`) for the authorized team so employee filtering is complete regardless of pagination.
- **Correction Review, Stale Handling & Audit:** `ManagerCorrectionReviewDialog` compares immutable `originalStart`/`originalEnd` (including `Missing clock-out (null)`), historical `beforeStart`/`beforeEnd`/`beforeMinutes`, and `proposedStart`/`proposedEnd`/`proposedMinutes`. Stale requests (`isStale: true`) disable approval and allow rejection with a required `reviewNote` (3–500 chars); `approve`/`reject` disable retries (`retry: false`), require confirmation dialogs, and invalidate attendance, report, correction, and audit queries.
- **Cross-Role Reconciliation & CSV Consistency:** Verified end-to-end across independent `EMPLOYEE` and `MANAGER` browser contexts (`MGR-08`..`MGR-20`), updating `450` (`7h 30m`) to `480` (`8h`) while preserving original `17:00` and reflecting `480` in both manager and employee CSV exports.
- **Requirement-to-Test Mapping (`MGR-01` .. `MGR-24`):** Covered by real-browser Playwright integration tests in [manager-workspace.spec.ts](../apps/web/e2e/manager-workspace.spec.ts) across `320px`, `375px`, `390px`, `768px`, `1024px`, and `1440px` viewports.
