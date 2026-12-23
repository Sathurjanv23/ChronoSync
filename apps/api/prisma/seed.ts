import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CorrectionStatus, PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';

export const DEMO_TIMEZONE = 'Asia/Colombo';
export const DEMO_PASSWORD = 'DemoPass123!';

function ensureDatabaseUrl(): void {
  if (process.env.DATABASE_URL) {
    return;
  }
  const candidates = [resolve(process.cwd(), '../../.env'), resolve(process.cwd(), '.env')];
  const rootEnvPath = candidates.find((p) => existsSync(p));
  if (!rootEnvPath) {
    return;
  }
  const lines = readFileSync(rootEnvPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function colomboToUtc(isoLocal: string): Date {
  const dt = DateTime.fromISO(isoLocal, { zone: DEMO_TIMEZONE });
  if (!dt.isValid) {
    throw new Error(`Invalid seed datetime: ${isoLocal} (${dt.invalidReason})`);
  }
  return dt.toUTC().toJSDate();
}

export async function runSeed(prisma: PrismaClient): Promise<void> {
  const existingTeams = await prisma.team.count();
  if (existingTeams > 0) {
    console.log(
      'Seed skipped: database already contains team records. Use db:reset for clean re-seed.',
    );
    return;
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  await prisma.$transaction(async (prisma) => {
    // 1. Teams
    const engineering = await prisma.team.create({
      data: { name: 'Engineering' },
    });
    const operations = await prisma.team.create({
      data: { name: 'Operations' },
    });

    // 2. Employees & Managers (fictional demo accounts)
    const nadiaManager = await prisma.employee.create({
      data: {
        teamId: engineering.id,
        name: 'Nadia Perera',
        email: 'nadia.manager@chronosync.demo',
        passwordHash,
        role: Role.MANAGER,
      },
    });

    const kasunEmp = await prisma.employee.create({
      data: {
        teamId: engineering.id,
        name: 'Kasun Silva',
        email: 'kasun.emp@chronosync.demo',
        passwordHash,
        role: Role.EMPLOYEE,
      },
    });

    const amayaEmp = await prisma.employee.create({
      data: {
        teamId: engineering.id,
        name: 'Amaya Fernando',
        email: 'amaya.emp@chronosync.demo',
        passwordHash,
        role: Role.EMPLOYEE,
      },
    });

    // Dedicated idle account for live clock-in demonstrations
    await prisma.employee.create({
      data: {
        teamId: engineering.id,
        name: 'Dinesh Jayawardena',
        email: 'dinesh.idle@chronosync.demo',
        passwordHash,
        role: Role.EMPLOYEE,
      },
    });

    const rohanManager = await prisma.employee.create({
      data: {
        teamId: operations.id,
        name: 'Rohan Wijesinghe',
        email: 'rohan.manager@chronosync.demo',
        passwordHash,
        role: Role.MANAGER,
      },
    });

    const tharinduEmp = await prisma.employee.create({
      data: {
        teamId: operations.id,
        name: 'Tharindu Bandara',
        email: 'tharindu.emp@chronosync.demo',
        passwordHash,
        role: Role.EMPLOYEE,
      },
    });

    const sajiniEmp = await prisma.employee.create({
      data: {
        teamId: operations.id,
        name: 'Sajini De Silva',
        email: 'sajini.emp@chronosync.demo',
        passwordHash,
        role: Role.EMPLOYEE,
      },
    });

    // 3. Normal 09:00-17:00 session with 30-min break (450 min) + pending 17:00->17:30 correction (480 min)
    const normalStart = colomboToUtc('2026-12-15T09:00:00');
    const normalEnd = colomboToUtc('2026-12-15T17:00:00');
    const normalSession = await prisma.attendanceSession.create({
      data: {
        employeeId: kasunEmp.id,
        originalStart: normalStart,
        originalEnd: normalEnd,
        currentStart: normalStart,
        currentEnd: normalEnd,
        version: 1,
      },
    });

    await prisma.break.create({
      data: {
        sessionId: normalSession.id,
        start: colomboToUtc('2026-12-15T12:00:00'),
        end: colomboToUtc('2026-12-15T12:30:00'),
      },
    });

    const pendingCorrection = await prisma.correctionRequest.create({
      data: {
        sessionId: normalSession.id,
        requesterId: kasunEmp.id,
        baseVersion: 1,
        beforeStart: normalStart,
        beforeEnd: normalEnd,
        proposedStart: normalStart,
        proposedEnd: colomboToUtc('2026-12-15T17:30:00'),
        reason: 'Stayed 30 minutes extra to finish deployment handoff.',
        status: CorrectionStatus.PENDING,
      },
    });

    await prisma.auditEvent.create({
      data: {
        actorId: kasunEmp.id,
        sessionId: normalSession.id,
        correctionId: pendingCorrection.id,
        action: 'CORRECTION_REQUESTED',
        before: {
          currentStart: normalStart.toISOString(),
          currentEnd: normalEnd.toISOString(),
          version: 1,
        },
        after: {
          proposedStart: normalStart.toISOString(),
          proposedEnd: colomboToUtc('2026-12-15T17:30:00').toISOString(),
        },
      },
    });

    // 4. Overnight 22:00-02:00 session without breaks (240 min)
    const overnightStart = colomboToUtc('2026-12-15T22:00:00');
    const overnightEnd = colomboToUtc('2026-12-16T02:00:00');
    const overnightSession = await prisma.attendanceSession.create({
      data: {
        employeeId: amayaEmp.id,
        originalStart: overnightStart,
        originalEnd: overnightEnd,
        currentStart: overnightStart,
        currentEnd: overnightEnd,
        version: 1,
      },
    });

    await prisma.auditEvent.create({
      data: {
        actorId: amayaEmp.id,
        sessionId: overnightSession.id,
        action: 'CLOCK_OUT',
        before: { currentStart: overnightStart.toISOString(), currentEnd: null },
        after: {
          currentStart: overnightStart.toISOString(),
          currentEnd: overnightEnd.toISOString(),
        },
      },
    });

    // 5. Incomplete session with missing clock-out (>16h old, null end)
    const staleStart = colomboToUtc('2026-12-14T08:30:00');
    const staleSession = await prisma.attendanceSession.create({
      data: {
        employeeId: tharinduEmp.id,
        originalStart: staleStart,
        originalEnd: null,
        currentStart: staleStart,
        currentEnd: null,
        version: 1,
      },
    });

    await prisma.auditEvent.create({
      data: {
        actorId: tharinduEmp.id,
        sessionId: staleSession.id,
        action: 'CLOCK_IN',
        before: {},
        after: { currentStart: staleStart.toISOString(), currentEnd: null },
      },
    });

    // 6. Session with multiple valid non-overlapping breaks (09:00-18:00 minus 15m and 45m = 480 min)
    const multiBreakStart = colomboToUtc('2026-12-16T09:00:00');
    const multiBreakEnd = colomboToUtc('2026-12-16T18:00:00');
    const multiBreakSession = await prisma.attendanceSession.create({
      data: {
        employeeId: sajiniEmp.id,
        originalStart: multiBreakStart,
        originalEnd: multiBreakEnd,
        currentStart: multiBreakStart,
        currentEnd: multiBreakEnd,
        version: 1,
      },
    });

    await prisma.break.createMany({
      data: [
        {
          sessionId: multiBreakSession.id,
          start: colomboToUtc('2026-12-16T11:00:00'),
          end: colomboToUtc('2026-12-16T11:15:00'),
        },
        {
          sessionId: multiBreakSession.id,
          start: colomboToUtc('2026-12-16T13:00:00'),
          end: colomboToUtc('2026-12-16T13:45:00'),
        },
      ],
    });

    // 7. Approved correction demonstrating preserved original timestamps & audit record
    const origStart = colomboToUtc('2026-12-14T09:15:00');
    const origEnd = colomboToUtc('2026-12-14T17:00:00');
    const correctedStart = colomboToUtc('2026-12-14T09:00:00');
    const approvedSession = await prisma.attendanceSession.create({
      data: {
        employeeId: kasunEmp.id,
        originalStart: origStart,
        originalEnd: origEnd,
        currentStart: correctedStart,
        currentEnd: origEnd,
        version: 2,
      },
    });

    const approvedCorrection = await prisma.correctionRequest.create({
      data: {
        sessionId: approvedSession.id,
        requesterId: kasunEmp.id,
        baseVersion: 1,
        beforeStart: origStart,
        beforeEnd: origEnd,
        proposedStart: correctedStart,
        proposedEnd: origEnd,
        reason: 'Badge reader delay at morning entry.',
        status: CorrectionStatus.APPROVED,
        reviewerId: nadiaManager.id,
        reviewNote: 'Verified with lobby entry log.',
        reviewedAt: colomboToUtc('2026-12-14T18:00:00'),
      },
    });

    await prisma.auditEvent.create({
      data: {
        actorId: nadiaManager.id,
        sessionId: approvedSession.id,
        correctionId: approvedCorrection.id,
        action: 'CORRECTION_APPROVED',
        before: {
          currentStart: origStart.toISOString(),
          currentEnd: origEnd.toISOString(),
          version: 1,
        },
        after: {
          currentStart: correctedStart.toISOString(),
          currentEnd: origEnd.toISOString(),
          version: 2,
        },
      },
    });

    // 8. Rejected correction request (leaves session values intact; dated before Tharindu's open 2026-12-14 session)
    const rejStart = colomboToUtc('2026-12-13T09:00:00');
    const rejEnd = colomboToUtc('2026-12-13T17:00:00');
    const rejectedSession = await prisma.attendanceSession.create({
      data: {
        employeeId: tharinduEmp.id,
        originalStart: rejStart,
        originalEnd: rejEnd,
        currentStart: rejStart,
        currentEnd: rejEnd,
        version: 1,
      },
    });

    const rejectedCorrection = await prisma.correctionRequest.create({
      data: {
        sessionId: rejectedSession.id,
        requesterId: tharinduEmp.id,
        baseVersion: 1,
        beforeStart: rejStart,
        beforeEnd: rejEnd,
        proposedStart: rejStart,
        proposedEnd: colomboToUtc('2026-12-13T18:00:00'),
        reason: 'Requesting extra hour for post-shift wrap-up.',
        status: CorrectionStatus.REJECTED,
        reviewerId: rohanManager.id,
        reviewNote: 'No overtime pre-approval on file.',
        reviewedAt: colomboToUtc('2026-12-13T19:00:00'),
      },
    });

    await prisma.auditEvent.create({
      data: {
        actorId: rohanManager.id,
        sessionId: rejectedSession.id,
        correctionId: rejectedCorrection.id,
        action: 'CORRECTION_REJECTED',
        before: {
          currentStart: rejStart.toISOString(),
          currentEnd: rejEnd.toISOString(),
          version: 1,
        },
        after: {
          currentStart: rejStart.toISOString(),
          currentEnd: rejEnd.toISOString(),
          version: 1,
        },
      },
    });
  });

  console.log(
    'Seed completed: 2 teams, 7 accounts, 6 attendance sessions, 3 breaks, 3 corrections, 5 audit events.',
  );
}

// Execute when run directly via `tsx prisma/seed.ts`
const isDirectRun = process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js');

if (isDirectRun) {
  ensureDatabaseUrl();
  const prisma = new PrismaClient();
  runSeed(prisma)
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
