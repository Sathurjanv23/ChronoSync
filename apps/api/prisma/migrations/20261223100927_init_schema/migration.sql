-- CreateEnum
CREATE TYPE "Role" AS ENUM ('EMPLOYEE', 'MANAGER');

-- CreateEnum
CREATE TYPE "CorrectionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "Team" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" UUID NOT NULL,
    "teamId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'EMPLOYEE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceSession" (
    "id" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "originalStart" TIMESTAMPTZ(3) NOT NULL,
    "originalEnd" TIMESTAMPTZ(3),
    "currentStart" TIMESTAMPTZ(3) NOT NULL,
    "currentEnd" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Break" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "start" TIMESTAMPTZ(3) NOT NULL,
    "end" TIMESTAMPTZ(3),

    CONSTRAINT "Break_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorrectionRequest" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "requesterId" UUID NOT NULL,
    "baseVersion" INTEGER NOT NULL,
    "beforeStart" TIMESTAMPTZ(3) NOT NULL,
    "beforeEnd" TIMESTAMPTZ(3),
    "proposedStart" TIMESTAMPTZ(3) NOT NULL,
    "proposedEnd" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CorrectionStatus" NOT NULL DEFAULT 'PENDING',
    "reviewerId" UUID,
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CorrectionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "correctionId" UUID,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Team_name_key" ON "Team"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_email_key" ON "Employee"("email");

-- CreateIndex
CREATE INDEX "Employee_teamId_idx" ON "Employee"("teamId");

-- CreateIndex
CREATE INDEX "AttendanceSession_employeeId_currentStart_idx" ON "AttendanceSession"("employeeId", "currentStart");

-- CreateIndex
CREATE INDEX "Break_sessionId_start_idx" ON "Break"("sessionId", "start");

-- CreateIndex
CREATE INDEX "CorrectionRequest_sessionId_status_idx" ON "CorrectionRequest"("sessionId", "status");

-- CreateIndex
CREATE INDEX "CorrectionRequest_requesterId_createdAt_idx" ON "CorrectionRequest"("requesterId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_sessionId_createdAt_idx" ON "AuditEvent"("sessionId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_actorId_createdAt_idx" ON "AuditEvent"("actorId", "createdAt");

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceSession" ADD CONSTRAINT "AttendanceSession_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Break" ADD CONSTRAINT "Break_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AttendanceSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionRequest" ADD CONSTRAINT "CorrectionRequest_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AttendanceSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionRequest" ADD CONSTRAINT "CorrectionRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorrectionRequest" ADD CONSTRAINT "CorrectionRequest_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AttendanceSession"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_correctionId_fkey" FOREIGN KEY ("correctionId") REFERENCES "CorrectionRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- PostgreSQL Integrity Constraints, Partial Unique Indexes & Triggers
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Partial unique indexes: at most one open session per employee,
--    one open break per session, and one pending correction per session.
CREATE UNIQUE INDEX "AttendanceSession_one_open_per_employee_idx"
    ON "AttendanceSession" ("employeeId")
    WHERE "currentEnd" IS NULL;

CREATE UNIQUE INDEX "Break_one_open_per_session_idx"
    ON "Break" ("sessionId")
    WHERE "end" IS NULL;

CREATE UNIQUE INDEX "CorrectionRequest_one_pending_per_session_idx"
    ON "CorrectionRequest" ("sessionId")
    WHERE "status" = 'PENDING';

-- 2. Duration, version, and review integrity CHECK constraints
ALTER TABLE "AttendanceSession"
    ADD CONSTRAINT "AttendanceSession_original_nonnegative_chk"
    CHECK ("originalEnd" IS NULL OR "originalEnd" >= "originalStart");

ALTER TABLE "AttendanceSession"
    ADD CONSTRAINT "AttendanceSession_current_nonnegative_chk"
    CHECK ("currentEnd" IS NULL OR "currentEnd" >= "currentStart");

ALTER TABLE "AttendanceSession"
    ADD CONSTRAINT "AttendanceSession_version_positive_chk"
    CHECK ("version" >= 1);

ALTER TABLE "Break"
    ADD CONSTRAINT "Break_positive_duration_chk"
    CHECK ("end" IS NULL OR "end" > "start");

ALTER TABLE "CorrectionRequest"
    ADD CONSTRAINT "CorrectionRequest_proposed_nonnegative_chk"
    CHECK ("proposedEnd" >= "proposedStart");

ALTER TABLE "CorrectionRequest"
    ADD CONSTRAINT "CorrectionRequest_before_nonnegative_chk"
    CHECK ("beforeEnd" IS NULL OR "beforeEnd" >= "beforeStart");

ALTER TABLE "CorrectionRequest"
    ADD CONSTRAINT "CorrectionRequest_no_self_review_chk"
    CHECK ("reviewerId" IS NULL OR "reviewerId" <> "requesterId");

ALTER TABLE "CorrectionRequest"
    ADD CONSTRAINT "CorrectionRequest_review_fields_chk"
    CHECK (
        ("status" = 'PENDING' AND "reviewerId" IS NULL AND "reviewedAt" IS NULL)
        OR ("status" IN ('APPROVED', 'REJECTED') AND "reviewerId" IS NOT NULL AND "reviewedAt" IS NOT NULL)
    );

-- 3. Exclusion constraints preventing overlapping half-open [start, end) intervals
ALTER TABLE "AttendanceSession"
    ADD CONSTRAINT "AttendanceSession_no_overlap_excl"
    EXCLUDE USING gist (
        "employeeId" WITH =,
        tstzrange("currentStart", COALESCE("currentEnd", 'infinity'::timestamptz), '[)') WITH &&
    );

ALTER TABLE "Break"
    ADD CONSTRAINT "Break_no_overlap_excl"
    EXCLUDE USING gist (
        "sessionId" WITH =,
        tstzrange("start", COALESCE("end", 'infinity'::timestamptz), '[)') WITH &&
    );

-- 4. Immutability trigger: originalStart is immutable; originalEnd can be set once (from NULL) and never overwritten
CREATE OR REPLACE FUNCTION enforce_attendance_original_immutability()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW."originalStart" IS DISTINCT FROM OLD."originalStart" THEN
        RAISE EXCEPTION 'originalStart is immutable once created';
    END IF;

    IF OLD."originalEnd" IS NOT NULL AND NEW."originalEnd" IS DISTINCT FROM OLD."originalEnd" THEN
        RAISE EXCEPTION 'originalEnd cannot be modified once populated';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AttendanceSession_original_immutable_trg"
    BEFORE UPDATE ON "AttendanceSession"
    FOR EACH ROW
    EXECUTE FUNCTION enforce_attendance_original_immutability();

-- 5. Append-only trigger on AuditEvent: disallow UPDATE and DELETE
CREATE OR REPLACE FUNCTION enforce_audit_event_append_only()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'AuditEvent is append-only and cannot be modified (%)', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AuditEvent_append_only_trg"
    BEFORE UPDATE OR DELETE ON "AuditEvent"
    FOR EACH ROW
    EXECUTE FUNCTION enforce_audit_event_append_only();
