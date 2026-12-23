# ChronoSync — Entity Relationship Diagram & Database Invariants

## Entity Relationship Diagram

```mermaid
erDiagram
    Team ||--o{ Employee : "employs"
    Employee ||--o{ AttendanceSession : "records"
    AttendanceSession ||--o{ Break : "contains"
    AttendanceSession ||--o{ CorrectionRequest : "targets"
    Employee ||--o{ CorrectionRequest : "requests (requesterId)"
    Employee ||--o{ CorrectionRequest : "reviews (reviewerId)"
    Employee ||--o{ AuditEvent : "performs (actorId)"
    AttendanceSession ||--o{ AuditEvent : "audits (sessionId)"
    CorrectionRequest ||--o{ AuditEvent : "references (correctionId)"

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
        Role role "EMPLOYEE | MANAGER"
        timestamptz createdAt
    }

    AttendanceSession {
        uuid id PK
        uuid employeeId FK
        timestamptz originalStart
        timestamptz originalEnd "nullable"
        timestamptz currentStart
        timestamptz currentEnd "nullable"
        int version "default 1"
        timestamptz createdAt
    }

    Break {
        uuid id PK
        uuid sessionId FK
        timestamptz start
        timestamptz end "nullable"
    }

    CorrectionRequest {
        uuid id PK
        uuid sessionId FK
        uuid requesterId FK
        int baseVersion
        timestamptz beforeStart
        timestamptz beforeEnd "nullable"
        timestamptz proposedStart
        timestamptz proposedEnd
        string reason
        CorrectionStatus status "PENDING | APPROVED | REJECTED"
        uuid reviewerId FK "nullable"
        string reviewNote "nullable"
        timestamptz reviewedAt "nullable"
        timestamptz createdAt
    }

    AuditEvent {
        uuid id PK
        uuid actorId FK
        uuid sessionId FK
        uuid correctionId FK "nullable"
        string action
        json before "nullable"
        json after "nullable"
        timestamptz createdAt
    }
```

## Database-Enforced vs. Application-Enforced Invariants

> [!NOTE]
> Prisma models represent columns, foreign keys (`ON DELETE RESTRICT`), and standard indexes. Partial unique indexes, `btree_gist` exclusion constraints, `CHECK` constraints, and triggers are implemented explicitly in [migration.sql](../apps/api/prisma/migrations/20261223100927_init_schema/migration.sql) rather than in `schema.prisma`.

### Enforced Directly by PostgreSQL
- **One Open Session per Employee:** Partial unique index `AttendanceSession_one_open_per_employee_idx` (`WHERE "currentEnd" IS NULL`).
- **One Open Break per Session:** Partial unique index `Break_one_open_per_session_idx` (`WHERE "end" IS NULL`).
- **One Pending Correction per Session:** Partial unique index `CorrectionRequest_one_pending_per_session_idx` (`WHERE "status" = 'PENDING'`).
- **Non-Overlapping Effective Attendance & Breaks:** `btree_gist` half-open `[start, end)` exclusion constraints `AttendanceSession_no_overlap_excl` and `Break_no_overlap_excl`.
- **Valid Durations & Versions:** `CHECK` constraints (`AttendanceSession_original_nonnegative_chk`, `AttendanceSession_current_nonnegative_chk`, `AttendanceSession_version_positive_chk`, `Break_positive_duration_chk`, `CorrectionRequest_proposed_nonnegative_chk`, non-self-review, and valid review-state combinations).
- **Immutable Original Timestamps:** Trigger `AttendanceSession_original_immutable_trg` prevents modifying `originalStart` or changing a non-null `originalEnd`.
- **Append-Only Audit Trail:** Trigger `AuditEvent_append_only_trg` blocks `UPDATE` and `DELETE` on `AuditEvent`.
- **History Preservation:** `ON DELETE RESTRICT` on all foreign keys prevents deleting teams, employees, sessions, or corrections with history.

### Enforced by NestJS Application Services (Inside Locked Transactions)
- **Per-Employee Serialization:** `acquireEmployeeLock(tx, employeeId)` (`SELECT id FROM "Employee" WHERE id = $1 FOR UPDATE`) serializes all attendance mutations and correction approvals/rejections per employee.
- **Optimistic Version Checks:** `CorrectionRequest.baseVersion` vs. `AttendanceSession.version` rejects stale approvals with `409 STALE_CORRECTION`.
- **Cross-Table Break Enclosure & Open-Break Clock-Out Guard:** Services verify no open break exists before clock-out or correction approval, and that all breaks fall within `[proposedStart, proposedEnd]`.
- **Missing-Clock-Out Recovery Rule:** Approving a correction on an overdue open session sets `currentEnd` only while keeping `originalEnd = NULL`.
- **Team-Scoped Authorization & Role Revalidation:** Services re-read persisted `Employee` `role` and `teamId` inside the transaction before applying approvals/rejections.
