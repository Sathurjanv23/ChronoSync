# ChronoSync — 4m 30s Demonstration Script & Preparation Checklist

> [!NOTE]
> **Recording Status:** Not yet recorded. This script prepares the candidate to record the 3–5 minute SE-10 assessment demonstration against local seeded fixtures.

## Pre-Recording Preparation Checklist

1. **Start PostgreSQL:** `docker compose up -d --wait` (verify healthy).
2. **Reset & Seed Disposable Demo Data:** `npm run db:reset` (only on local `chronosync` demo DB; ensures `kasun.emp`'s `2026-12-15` correction is `PENDING` and `dinesh.idle` is `IDLE`).
3. **Start API & Web:** `npm run dev` (API `:4000`, Web `:3000`).
4. **Verify Health:** Open `http://localhost:4000/health` (`{"status":"ok","service":"chronosync-api"}`).
5. **Prepare Two Independent Browser Profiles:**
   - Profile A (Employee): normal Chrome window at `http://localhost:3000/login`.
   - Profile B (Manager): Incognito/separate Chrome window at `http://localhost:3000/login` (so `HttpOnly` cookies never collide).
6. **Prepare Environment:** Clear browser downloads folder for CSV verification, close private tabs/editor `.env` files, and set screen recording to `1080p` (`1920x1080`).

---

## Timestamped Walkthrough (`04:30` Target)

### `00:00–00:20` — Project Introduction
- **Screen:** `README.md` / Login screen (`http://localhost:3000/login`).
- **Narration:** "Hello, I'm presenting ChronoSync, a full-stack attendance and timesheet reconciliation system built for the SE-10 assessment using Next.js App Router, NestJS, Prisma, and PostgreSQL. All timestamps are stored as UTC instants, displayed in a configurable IANA timezone—defaulting to Asia/Colombo—and protected by per-employee PostgreSQL row locks and append-only audit events."

### `00:20–01:10` — Employee Login, Clock-In, Live Timer & Break Lifecycle
- **Account:** `dinesh.idle@chronosync.demo` / `DemoPass123!` (Profile A).
- **Actions:**
  1. Sign in -> lands on `/employee` (`Idle`).
  2. Click **Clock In** -> state transitions to `Working`, live timer starts from server `asOf` + `provisionalNetMilliseconds`.
  3. Click **Start Break** -> state transitions to `On Break`, net work timer pauses, break timer advances, and **Clock Out** is disabled.
  4. Click **End Break** -> returns to `Working`, net work timer resumes accurately.
  5. Click **Clock Out** -> confirm in modal -> finalizes session.
- **Narration:** "Signing in as Dinesh, an idle employee, we clock in using a server-generated UTC timestamp. Starting a break pauses the provisional net working timer and disables clock-out. Ending the break resumes work, and clocking out finalizes the shift."

### `01:10–01:40` — Attendance History, Normal / Overnight / Incomplete Records
- **Actions:** Sign out of `dinesh.idle`, sign in as `kasun.emp@chronosync.demo` / `DemoPass123!` (or show `amaya.emp` for overnight `22:00–02:00` = `4h` / `240m`). On `/employee/attendance`, point out `2026-12-15` (`09:00–17:00` minus `30m` break = `7h 30m` / `450m`, `Pending` correction) and `2026-12-14` (`Approved` correction preserving `originalStart 09:15` alongside `effective 09:00`).
- **Narration:** "In My Attendance, original and effective timestamps remain distinct. Normal shifts subtract exact break milliseconds—here 09:00 to 17:00 minus a 30-minute break equals 450 minutes—while overnight shifts are assigned to their local start date, and incomplete shifts show an em dash rather than zero."

### `01:40–02:20` — Employee Correction (`450 -> 480` Minutes)
- **Actions:** On `/employee/corrections`, open `kasun.emp`'s existing seeded `2026-12-15` `PENDING` correction (`17:00 -> 17:30`, `"Stayed 30 minutes extra to finish deployment handoff."`) — **do not** attempt to submit a duplicate pending request on `2026-12-15`. Click **Details** to show `7h 30m` (`450m`) before vs `8h (+30 min)` (`480m`) proposed. (If demonstrating a fresh submission instead, use a completed session that has `correctionStatus: None`, such as `dinesh.idle`'s newly clocked-out shift.)
- **Narration:** "Kasun's December 15 session has a pending correction proposing to extend clock-out from 17:00 to 17:30, increasing net work from 450 to 480 minutes while preserving the original 17:00 timestamp."

### `02:20–03:10` — Manager Login, Review & Approval
- **Account:** `nadia.manager@chronosync.demo` / `DemoPass123!` (Profile B).
- **Actions:**
  1. Sign in -> lands on `/manager` (`Engineering Overview`).
  2. Navigate to **Review Corrections** (`/manager/corrections`).
  3. Click **Review** on Kasun's `2026-12-15` request -> inspect **Original (Immutable)**, **Before (At Submission)**, and **Proposed** (`+30 min`).
  4. Enter review note `"Verified with deployment handoff log."`, click **Approve** -> **Confirm Approval**.
- **Narration:** "In an independent manager session, Nadia reviews the side-by-side original, before, and proposed snapshot and approves the correction inside a locked PostgreSQL transaction."

### `03:10–03:40` — Original Timestamp Preservation, Audit History & Updated CSV
- **Actions:**
  1. On `/manager/attendance` (filter `2026-12-15`), show `Out: 2026-12-15 17:00` (Original) vs `Out: 2026-12-15 17:30` (Effective) and `8h` worked.
  2. Click **Audit** -> show chronological `CORRECTION_APPROVED` event.
  3. Navigate to `/manager/reports` -> click **Export Team CSV**, open downloaded CSV to show `480` minutes and preserved original `17:00`.
  4. Refresh Profile A (`/employee/attendance`) -> Kasun now sees `8h` (`480` min).
- **Narration:** "Team Attendance and the audit timeline prove original 17:00 is preserved while effective time is 17:30. The exported CSV matches the UI total of 480 minutes, and refreshing the employee view reflects the same update."

### `03:40–04:10` — Safe Failure Demonstration
- **Actions:** In PowerShell (with `cookies.txt` for an already-working or already-reviewed request), or by attempting `POST /attendance/break-end` without an open break, show HTTP `409 Conflict` (`NO_ACTIVE_BREAK` or `CORRECTION_ALREADY_REVIEWED`) returning a clean JSON error with zero partial DB mutation.
- **Narration:** "Invalid or concurrent operations—such as ending a break before starting one or approving a correction twice—are rejected atomically with HTTP 409 Conflict and leave persisted records untouched."

### `04:10–04:30` — Test Evidence, Architecture & Conclusion
- **Screen:** `docs/test-evidence.md` / terminal test summary.
- **Narration:** "All 72 automated tests—spanning PostgreSQL constraint tests, concurrent Supertest integration suites, and real-browser Playwright E2E workflows—pass cleanly against an isolated test database. Thank you for reviewing ChronoSync."
