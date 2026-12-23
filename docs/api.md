# ChronoSync API Documentation

## Authentication Overview

- **Mechanism:** Signed JWT (`HS256`) stored in an `HttpOnly`, `SameSite=Lax` (configurable) cookie (`chronosync_token`). Tokens are never returned in JSON response bodies or stored in `localStorage`.
- **Claims:** `sub` (employee UUID), `iss` (`chronosync-api`), `aud` (`chronosync-web`), `iat`, `exp` (`8h` default, aligned with cookie `maxAge`).
- **Fresh Authorization Resolution:** Every authenticated request verifies the JWT and queries PostgreSQL for the employee's current `role` and `teamId`.
- **Logout Behavior:** `POST /auth/logout` clears the browser cookie with matching attributes (`httpOnly`, `secure`, `sameSite`, `path: '/'`). Because JWTs are stateless, no server-side token revocation list is maintained.
- **Rate Limiting:** `POST /auth/login` is rate-limited per IP (default `10` requests per `60s`, returning `429 Too Many Requests` with `Retry-After`).
- **Swagger UI:** Available at `http://localhost:4000/api/docs` when `SWAGGER_ENABLED=true` (disabled in `production` by default).

## Endpoints (Implemented in Stage 01–03)

### `GET /health` (Public)
- **Response `200`:** `{"status":"ok","service":"chronosync-api"}`

### `POST /auth/login` (Public, Rate-Limited)
- **Request Body:**
```json
{
  "email": "kasun.emp@chronosync.demo",
  "password": "DemoPass123!"
}
```
- **Response `200`** (sets `Set-Cookie: chronosync_token=...; HttpOnly; SameSite=Lax; Path=/`):
```json
{
  "user": {
    "id": "7b7f5a3e-9a4e-4b3c-8f1d-1b2c3d4e5f6a",
    "email": "kasun.emp@chronosync.demo",
    "name": "Kasun Silva",
    "role": "EMPLOYEE",
    "teamId": "3e2f1a0b-5c4d-4e6f-9a8b-7c6d5e4f3a2b",
    "teamName": "Engineering"
  }
}
```
- **Response `400`** (validation error / unexpected fields): `{"statusCode":400,"message":["email must be an email"],"error":"Bad Request"}`
- **Response `401`** (wrong password or unknown email): `{"statusCode":401,"message":"Invalid email or password","error":"Unauthorized"}`
- **Response `429`** (rate limit exceeded): `{"statusCode":429,"message":"Too many login attempts. Please try again later.","retryAfterSeconds":60}`

### `POST /auth/logout` (Public)
- **Response `200`** (clears cookie): `{"message":"Logged out"}`

### `GET /auth/me` (Authenticated)
- **Response `200`:** Same `user` profile object as `POST /auth/login` (never includes `passwordHash`).
- **Response `401`:** Missing, invalid, or expired authentication cookie.

## Testing Cookie-Authenticated Endpoints Locally

```powershell
# 1. Login and save cookie jar
curl.exe -i -c cookies.txt -X POST http://localhost:4000/auth/login `
  -H "Content-Type: application/json" `
  -H "Origin: http://localhost:3000" `
  -d "{\"email\":\"kasun.emp@chronosync.demo\",\"password\":\"DemoPass123!\"}"

# 2. Call authenticated endpoint with cookie jar
curl.exe -i -b cookies.txt http://localhost:4000/auth/me

# 3. Logout and clear cookie (cookie-authenticated mutations require trusted Origin/Referer)
curl.exe -i -b cookies.txt -c cookies.txt -X POST http://localhost:4000/auth/logout `
  -H "Origin: http://localhost:3000"
```

## Planned Endpoints (Deferred to Stage 04–06)

The following routes are not yet implemented; their authorization policies are prepared in [authorization.policy.ts](../apps/api/src/auth/authorization.policy.ts):
- **Stage 04 (Attendance):** `GET /attendance/active`, `POST /attendance/clock-in`, `POST /attendance/break-start`, `POST /attendance/break-end`, `POST /attendance/clock-out`, `GET /attendance/history`
- **Stage 05 (Corrections):** `POST /corrections`, `GET /corrections`, `POST /corrections/:id/approve`, `POST /corrections/:id/reject`, `GET /attendance/:id/audit`
- **Stage 06 (Reporting):** `GET /attendance/team`, `GET /attendance/export`

## Attendance Endpoints (Implemented in Stage 04)

All `/attendance/*` routes require authentication (`chronosync_token` HttpOnly cookie) and `EMPLOYEE` role (`@Roles(Role.EMPLOYEE)`). Mutations accept only an empty body (`{}`) and reject injected `employeeId`, `role`, `teamId`, or `timestamp` fields (`400 Bad Request`).

### Domain Error Codes
- `ACTIVE_SESSION_EXISTS` (`409`) — Employee already has an open attendance session
- `NO_ACTIVE_SESSION` (`409`) — Operation requires an open attendance session
- `ACTIVE_BREAK_EXISTS` (`409`) — Session already has an open break
- `NO_ACTIVE_BREAK` (`409`) — `break-end` called with no open break
- `BREAK_MUST_END_BEFORE_CLOCK_OUT` (`409`) — `clock-out` attempted while a break is open
- `INVALID_TIME_INTERVAL` (`400`) — Invalid timezone, date range, or non-positive break duration
- `ATTENDANCE_CONFLICT` (`409`) — Concurrent constraint or interval overlap conflict

### `POST /attendance/clock-in` (`201 Created`)
Starts an open session with server UTC timestamp (`originalStart = currentStart`, `originalEnd = null`, `currentEnd = null`, `version = 1`) and writes `CLOCK_IN` audit event.

### `POST /attendance/break-start` (`200 OK`)
Starts an open break on the active session (`state: "ON_BREAK"`) and writes `BREAK_START` audit event.

### `POST /attendance/break-end` (`200 OK`)
Closes the active break (requiring `end > start`), transitions back to `state: "WORKING"`, and writes `BREAK_END` audit event.

### `POST /attendance/clock-out` (`200 OK`)
Finalizes the active session (requiring all breaks closed), initializes `originalEnd` if `NULL`, updates `currentEnd`, increments `version`, calculates `workedMinutes = floor((end - start - sum(break_ms)) / 60000)`, and writes `CLOCK_OUT` audit event.
- **Response `200`:**
```json
{
  "sessionId": "12345678-1234-4a5b-9c0d-111122223333",
  "originalStart": "2026-12-20T03:30:00.000Z",
  "originalEnd": "2026-12-20T11:30:00.000Z",
  "currentStart": "2026-12-20T03:30:00.000Z",
  "currentEnd": "2026-12-20T11:30:00.000Z",
  "version": 2,
  "breakMinutes": 30,
  "workedMinutes": 450,
  "state": "IDLE"
}
```

### `GET /attendance/active` (`200 OK`)
Returns current `state` (`IDLE | WORKING | ON_BREAK`), `sessionId`, `activeBreak`, `completedBreakMinutes`, `completedBreakMilliseconds`, `asOf`, provisional live `provisionalElapsedMinutes` / `provisionalElapsedMilliseconds`, `provisionalNetMinutes` / `provisionalNetMilliseconds`, and `missingClockOutWarning` (`elapsed >= MISSING_CLOCKOUT_HOURS`).

### `GET /attendance/history` (`200 OK`)
Query params: `from` (`YYYY-MM-DD`), `to` (`YYYY-MM-DD`), `timezone` (IANA, default `Asia/Colombo`), `status` (`ALL | ACTIVE | OVERDUE | COMPLETED`), `page` (`>=1`), `pageSize` (`1..100`). Returns employee-scoped sessions with `localDate` (assigned to local `currentStart` date), `breakMinutes`, `workedMinutes` (`null` if open), and latest `correctionStatus`.

## Correction Workflow & Audit Endpoints (Implemented in Stage 05)

### Domain Error Codes
- `CORRECTION_ALREADY_PENDING` (`409`) — Session already has a `PENDING` correction request
- `CORRECTION_ALREADY_REVIEWED` (`409`) — Correction has already been `APPROVED` or `REJECTED`
- `STALE_CORRECTION` (`409`) — `AttendanceSession.version` changed since submission (`version !== baseVersion`)
- `INVALID_CORRECTION_INTERVAL` (`400`) — Ambiguous timestamp without offset, negative duration, future timestamp, or no change
- `CORRECTION_ATTENDANCE_CONFLICT` (`409`) — Proposed interval overlaps another attendance session
- `CORRECTION_BREAK_CONFLICT` (`409`) — Open break exists or an existing break falls outside `[proposedStart, proposedEnd]`

### `POST /corrections` (`201 Created`)
Submits a `PENDING` correction for the authenticated employee's own session, capturing `baseVersion`, `beforeStart`, `beforeEnd`, and writing `CORRECTION_REQUESTED` audit event.
- **Request:**
```json
{
  "sessionId": "12345678-1234-4a5b-9c0d-111122223333",
  "proposedEnd": "2026-12-15T17:30:00+05:30",
  "reason": "Stayed 30m extra for deployment handoff."
}
```
- **Response (`450` -> `480` min):** includes `beforeMinutes: 450`, `proposedMinutes: 480`, `adjustmentMinutes: 30`, `baseVersion: 1`, `currentVersion: 1`, `isStale: false`.

### `GET /corrections` (`200 OK`) & `GET /corrections/:id` (`200 OK`)
Employees see only their own requests; managers see only requests for their assigned team. Supports `status` (`ALL | PENDING | APPROVED | REJECTED`), `from`, `to`, `timezone`, `page`, `pageSize`.

### `POST /corrections/:id/approve` (`200 OK`, Manager Only)
Acquires the target employee's row lock, verifies `PENDING` status, team scope, non-self-review, `version === baseVersion`, and interval/break validity. Updates `currentStart`/`currentEnd` only (preserving `originalStart` and `originalEnd`, keeping `originalEnd = NULL` for missing clock-outs), increments `version`, marks `APPROVED`, and writes `CORRECTION_APPROVED` audit event.

### `POST /corrections/:id/reject` (`200 OK`, Manager Only)
Requires `reviewNote` (3–500 chars). Marks `PENDING` (including stale) requests `REJECTED` and writes `CORRECTION_REJECTED` audit event without altering `AttendanceSession` timestamps, breaks, or `version`.

### `GET /attendance/:id/audit` (`200 OK`)
Returns chronological `AuditEvent` records (`CLOCK_IN`, `BREAK_START`, `BREAK_END`, `CLOCK_OUT`, `CORRECTION_REQUESTED`, `CORRECTION_APPROVED`, `CORRECTION_REJECTED`) for the session owner or their team's manager.

## Team Reporting & CSV Export Endpoints (Implemented in Stage 06)

### `GET /attendance/team` (`200 OK`, Manager Only)
Returns team-scoped attendance rows, full-dataset `summary` totals (`totalRecords`, `completedCount`, `activeCount`, `overdueCount`, `incompleteCount`, `totalWorkedMinutes` or `null`, `totalBreakMinutes`, `pendingCorrectionCount`, `approvedCorrectedSessionCount`), `dailyTotals`, `timezone`, `asOf`, and pagination metadata.
- **Query Params:** `from`, `to` (`YYYY-MM-DD`, max `93`-day span), `timezone` (IANA, default `Asia/Colombo`), `status` (`ALL | ACTIVE | OVERDUE | COMPLETED`), `correctionStatus` (`ALL | NONE | PENDING | APPROVED | REJECTED`), `employeeId` (must belong to manager's team), `page`, `pageSize` (`1..100`).

### `GET /attendance/export` (`200 OK`, Employee & Manager)
Uses the exact same `AttendanceReportingService` query, authorization scope, filters, rounding, and ordering as `GET /attendance/team` (or employee self-scope).
- **Headers:** `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="chronosync-attendance-<scope>-<date>.csv"`, `Cache-Control: no-store`.
- **Limits:** Fails with `400 REPORT_EXPORT_LIMIT_EXCEEDED` if matching rows exceed `EXPORT_MAX_ROWS` (default `5000`); never silently truncates.
- **CSV Formula Injection & Nulls:** Text fields (`Employee Name`, `Team`) beginning with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'`. Numeric columns are never altered. Missing `workedMinutes` (`null`) is exported as an empty cell; completed `0`-minute sessions are exported as `0`.

## Frontend Integration Contract Summary (Stages 07–08)

- **API Base URL & Proxy:** `NEXT_PUBLIC_API_URL` (`http://localhost:4000`) or Next.js same-origin proxy (`API_INTERNAL_URL`).
- **Credentials & CSRF:** Browser requests must pass `credentials: 'include'` so the `HttpOnly` `chronosync_token` cookie is sent. All state-changing requests (`POST`/`PUT`/`PATCH`/`DELETE`) must originate from a configured `CORS_ORIGIN` (`http://localhost:3000`); `Origin: null` and `Sec-Fetch-Site: cross-site` are rejected (`403`).
- **Auth:** `POST /auth/login` (`{ email, password }`) → `200 { user: { id, email, name, role, teamId, teamName } }`; `POST /auth/logout` → `200 { message: 'Logged out' }`; `GET /auth/me` → `200 { user }`.
- **Attendance:** `GET /attendance/active` → `{ state, sessionId, originalStart, currentStart, activeBreak, completedBreakMinutes, completedBreakMilliseconds, asOf, provisionalElapsedMinutes, provisionalElapsedMilliseconds, provisionalNetMinutes, provisionalNetMilliseconds, missingClockOutWarning }`. `POST /attendance/clock-in | clock-out | break-start | break-end` accept `{}` only. `GET /attendance/history` accepts `from`, `to`, `timezone`, `status`, `correctionStatus`, `page`, `pageSize` and returns `{ timezone, page, pageSize, total, items }`.
- **Corrections & Audit:** `POST /corrections` (`{ sessionId, proposedStart?, proposedEnd?, reason }`); `GET /corrections` & `GET /corrections/:id`; `POST /corrections/:id/approve` (`{ reviewNote? }`); `POST /corrections/:id/reject` (`{ reviewNote }`); `GET /attendance/:id/audit` (`{ sessionId, events }`).
- **Team Report & CSV Export:** `GET /attendance/team` → `{ teamId, teamName, teamMembers, timezone, asOf, page, pageSize, total, summary, dailyTotals, items }`. `GET /attendance/export` downloads `text/csv; charset=utf-8` attachment (`Content-Disposition`).
- **Frontend Limitations:** No WebSocket push for live updates (client polls or computes local elapsed timer from `currentStart` and `asOf`); separate `/attendance/team` and `/attendance/export` calls reflect any intervening mutations.
