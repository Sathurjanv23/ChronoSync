import { PrismaClient } from '@prisma/client';
import { DateTime } from 'luxon';
import { DEMO_TIMEZONE, runSeed } from './seed';

const DEFAULT_TEST_DB_URL =
  'postgresql://chronosync:chronosync@localhost:5432/chronosync_test?schema=public';

function getTestDatabaseUrl(): string {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing E2E database reset when NODE_ENV=production.');
  }

  const url = process.env.TEST_DATABASE_URL || DEFAULT_TEST_DB_URL;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Invalid TEST_DATABASE_URL; refusing E2E reset.');
  }

  const allowedHosts = new Set(['localhost', '127.0.0.1', 'postgres']);
  if (!allowedHosts.has(parsed.hostname)) {
    throw new Error(
      `Refusing E2E reset on non-local host "${parsed.hostname}". Only localhost, 127.0.0.1, or postgres are permitted.`,
    );
  }

  const dbName = parsed.pathname.replace(/^\//, '');
  if (dbName === 'chronosync' || !dbName.endsWith('_test')) {
    throw new Error(
      `Refusing E2E reset on non-test database "${dbName}". TEST_DATABASE_URL must target an isolated *_test database.`,
    );
  }
  return url;
}

async function main(): Promise<void> {
  const testDbUrl = getTestDatabaseUrl();
  process.env.DATABASE_URL = testDbUrl;

  const prisma = new PrismaClient({
    datasources: { db: { url: testDbUrl } },
  });

  try {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "AuditEvent", "CorrectionRequest", "Break", "AttendanceSession", "Employee", "Team" RESTART IDENTITY CASCADE',
    );
    await runSeed(prisma);

    // Add a deterministic completed 0-minute session for dinesh.idle so WEB-13 & WEB-14
    // have both a completed 0-minute session and an eligible completed session to correct.
    const dinesh = await prisma.employee.findUniqueOrThrow({
      where: { email: 'dinesh.idle@chronosync.demo' },
    });

    const zeroInstant = DateTime.fromISO('2026-12-10T09:00:00', { zone: DEMO_TIMEZONE })
      .toUTC()
      .toJSDate();

    await prisma.attendanceSession.create({
      data: {
        employeeId: dinesh.id,
        originalStart: zeroInstant,
        originalEnd: zeroInstant,
        currentStart: zeroInstant,
        currentEnd: zeroInstant,
        version: 1,
      },
    });

    const completedStart = DateTime.fromISO('2026-12-12T09:00:00', { zone: DEMO_TIMEZONE })
      .toUTC()
      .toJSDate();
    const completedEnd = DateTime.fromISO('2026-12-12T17:00:00', { zone: DEMO_TIMEZONE })
      .toUTC()
      .toJSDate();

    const dineshSession = await prisma.attendanceSession.create({
      data: {
        employeeId: dinesh.id,
        originalStart: completedStart,
        originalEnd: completedEnd,
        currentStart: completedStart,
        currentEnd: completedEnd,
        version: 1,
      },
    });

    await prisma.auditEvent.create({
      data: {
        actorId: dinesh.id,
        sessionId: dineshSession.id,
        action: 'CLOCK_IN',
        after: {
          originalStart: completedStart.toISOString(),
          currentStart: completedStart.toISOString(),
          version: 1,
        },
      },
    });

    const kasun = await prisma.employee.findUniqueOrThrow({
      where: { email: 'kasun.emp@chronosync.demo' },
    });
    const kasunOpen = await prisma.attendanceSession.findFirst({
      where: { employeeId: kasun.id, currentEnd: null },
    });
    if (!kasunOpen) {
      const overdueStart = DateTime.fromISO('2026-12-20T09:00:00', { zone: DEMO_TIMEZONE })
        .toUTC()
        .toJSDate();
      await prisma.attendanceSession.create({
        data: {
          employeeId: kasun.id,
          originalStart: overdueStart,
          originalEnd: null,
          currentStart: overdueStart,
          currentEnd: null,
          version: 1,
        },
      });
    }

    // Add a deterministic 450-minute completed session for amaya.emp (2026-12-11)
    // for the end-to-end employee-to-manager 450 -> 480 reconciliation test.
    const amaya = await prisma.employee.findUniqueOrThrow({
      where: { email: 'amaya.emp@chronosync.demo' },
    });
    const amayaStart = DateTime.fromISO('2026-12-11T09:00:00', { zone: DEMO_TIMEZONE })
      .toUTC()
      .toJSDate();
    const amayaEnd = DateTime.fromISO('2026-12-11T17:00:00', { zone: DEMO_TIMEZONE })
      .toUTC()
      .toJSDate();
    const amayaSession = await prisma.attendanceSession.create({
      data: {
        employeeId: amaya.id,
        originalStart: amayaStart,
        originalEnd: amayaEnd,
        currentStart: amayaStart,
        currentEnd: amayaEnd,
        version: 1,
      },
    });
    await prisma.break.create({
      data: {
        sessionId: amayaSession.id,
        start: DateTime.fromISO('2026-12-11T12:00:00', { zone: DEMO_TIMEZONE }).toUTC().toJSDate(),
        end: DateTime.fromISO('2026-12-11T12:30:00', { zone: DEMO_TIMEZONE }).toUTC().toJSDate(),
      },
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('E2E seed failed:', err);
  process.exit(1);
});
