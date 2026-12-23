# ChronoSync Database & Architecture

## Entity Relationship Diagram

```mermaid
erDiagram
  Team ||--o{ Employee : "has members"
  Employee ||--o{ AttendanceSession : "records"
  Employee ||--o{ CorrectionRequest : "requests"
  Employee ||--o{ CorrectionRequest : "reviews"
  Employee ||--o{ AuditEvent : "acts"
  AttendanceSession ||--o{ Break : "contains"
  AttendanceSession ||--o{ CorrectionRequest : "targets"
  AttendanceSession ||--o{ AuditEvent : "logs"
  CorrectionRequest ||--o{ AuditEvent : "logs"

  Team {
    uuid id PK
    string name UK
    timestamptz createdAt
  }
  Employee {
    uuid id PK
    uuid teamId FK
    string name
    string email UK
    string passwordHash
    Role role
    timestamptz createdAt
  }
  AttendanceSession {
    uuid id PK
    uuid employeeId FK
    timestamptz originalStart
    timestamptz originalEnd
    timestamptz currentStart
    timestamptz currentEnd
    int version
    timestamptz createdAt
  }
  Break {
    uuid id PK
    uuid sessionId FK
    timestamptz start
    timestamptz end
  }
  CorrectionRequest {
    uuid id PK
    uuid sessionId FK
    uuid requesterId FK
    int baseVersion
    timestamptz beforeStart
    timestamptz beforeEnd
    timestamptz proposedStart
    timestamptz proposedEnd
    string reason
    CorrectionStatus status
    uuid reviewerId FK
    string reviewNote
    timestamptz reviewedAt
    timestamptz createdAt
  }
  AuditEvent {
    uuid id PK
    uuid actorId FK
    uuid sessionId FK
    uuid correctionId FK
    string action
    jsonb before
    jsonb after
    timestamptz createdAt
  }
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
- Correction approval will additionally check `version = baseVersion` (optimistic concurrency control) and increment `version` atomically, mapping constraint/version conflicts to HTTP `409 Conflict`.

## Timezone & Overnight Policy

- All database timestamp columns use `TIMESTAMPTZ(3)` storing UTC instants.
- Reporting and UI date grouping use IANA timezone identifiers (default: `Asia/Colombo`, `UTC+05:30`) via Luxon.
- Overnight sessions (e.g., `22:00` to `02:00` next day) are assigned wholly to the local `currentStart` date in the chosen reporting timezone.
- Worked minutes are computed as `floor((end - start - sum(break_ms)) / 60000)`.
- Open sessions and missing clock-outs (`currentEnd IS NULL`) have `null` finalized worked minutes (never `0`).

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
