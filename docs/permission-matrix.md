# ChronoSync — Permission Matrix

> [!IMPORTANT]
> Frontend route guards (`ProtectedRoute`) improve UX only. **All security boundaries are enforced server-side** by NestJS `AuthGuard`, `RolesGuard`, [authorization.policy.ts](../apps/api/src/auth/authorization.policy.ts), and PostgreSQL-scoped queries.

## Endpoint & Capability Matrix

| Capability | Endpoint(s) | Unauthenticated | `EMPLOYEE` | `MANAGER` | Enforcement Mechanism |
| --- | --- | --- | --- | --- | --- |
| Login / Logout | `POST /auth/login`, `POST /auth/logout` | Allowed | Allowed | Allowed | `@Public()` + `LoginRateLimitGuard` (`429`) + `OriginCheckMiddleware` (`403`) |
| Current Profile | `GET /auth/me` | `401` | Own profile | Own profile | Global `AuthGuard` + fresh PostgreSQL `Employee` lookup |
| Clock-In / Clock-Out / Break Start / Break End | `POST /attendance/clock-in`, `clock-out`, `break-start`, `break-end` | `401` | Own records only | `403` | `AuthGuard` + `@Roles(Role.EMPLOYEE)` + `user.id` scoping + `EmptyBodyPipe` |
| Active Attendance | `GET /attendance/active` | `401` | Own active state | `403` | `AuthGuard` + `@Roles(Role.EMPLOYEE)` + `user.id` scoping |
| Employee History | `GET /attendance/history` | `401` | Own records only | `403` | `AuthGuard` + `@Roles(Role.EMPLOYEE)` + `SELF_HISTORY` scope |
| Manager Team Report | `GET /attendance/team` | `401` | `403` | Assigned team only | `RolesGuard(Role.MANAGER)` + `teamId` query scope + `teamMembers` scoped |
| CSV Export | `GET /attendance/export` | `401` | Own records only | Assigned team only | `@Roles(Role.EMPLOYEE, Role.MANAGER)` + `AttendanceReportingService` scope |
| Submit Correction | `POST /corrections` | `401` | Own sessions only | Allowed for own sessions only (`403` on others) | `AuthGuard` + `assertSelfAccess` (`session.employeeId === user.id`) |
| List / View Corrections | `GET /corrections`, `GET /corrections/:id` | `401` | Own requests only | Assigned team requests only | `assertSelfAccess` (employee) / `assertTeamReadAccess` (manager) |
| Approve / Reject Correction | `POST /corrections/:id/approve`, `reject` | `401` | `403` | Assigned team only; **cannot self-approve** | `@Roles(Role.MANAGER)` + in-tx `Employee` lookup + `assertCanReviewCorrection` |
| Attendance Audit History | `GET /attendance/:id/audit` | `401` | Own sessions only | Assigned team sessions only | `assertSelfAccess` (employee) / `assertTeamReadAccess` (manager) |
| Modify Original Timestamps | *(No endpoint)* | Blocked | Blocked | Blocked | No endpoint + PostgreSQL trigger `AttendanceSession_original_immutable_trg` |
| Modify / Delete Audit Events | *(No endpoint)* | Blocked | Blocked | Blocked | No endpoint + PostgreSQL trigger `AuditEvent_append_only_trg` |

## Key Authorization Rules

- **Never Trust Client Claims:** `employeeId`, `requesterId`, `reviewerId`, `role`, and `teamId` are derived exclusively from the verified `HttpOnly` JWT cookie (`sub`) and a fresh PostgreSQL `Employee` lookup—never from request bodies or stale token claims.
- **Cross-Team Denial:** Managers querying another team's `employeeId`, `correctionId`, or `sessionId` receive `403 Forbidden`.
- **Self-Review Prohibition:** `assertCanReviewCorrection` and the PostgreSQL `CHECK` constraint prohibit a manager from approving or rejecting their own correction request even if their role was promoted after submission.
