import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CorrectionStatus, PrismaClient, Role } from '@prisma/client';

function resolveTestDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) {
    return process.env.TEST_DATABASE_URL;
  }
  const candidates = [resolve(process.cwd(), '../../.env'), resolve(process.cwd(), '.env')];
  const rootEnvPath = candidates.find((p) => existsSync(p));
  if (rootEnvPath) {
    const lines = readFileSync(rootEnvPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex === -1) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      const val = trimmed.slice(eqIndex + 1).trim();
      if (key === 'TEST_DATABASE_URL' && val) {
        return val;
      }
    }
  }
  return 'postgresql://chronosync:chronosync@localhost:5432/chronosync_test?schema=public';
}

describe('PostgreSQL Schema & Integrity Constraints (Integration)', () => {
  const testDbUrl = resolveTestDatabaseUrl();
  let prisma: PrismaClient;
  let teamId: string;
  let empId: string;
  let mgrId: string;

  beforeAll(async () => {
    const parsed = new URL(testDbUrl);
    const dbName = parsed.pathname.replace(/^\//, '');
    if (!dbName.endsWith('_test')) {
      throw new Error(`Refusing to run DB integration tests against non-test database "${dbName}"`);
    }

    prisma = new PrismaClient({
      datasources: { db: { url: testDbUrl } },
    });
    await prisma.$connect();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "AuditEvent", "CorrectionRequest", "Break", "AttendanceSession", "Employee", "Team" RESTART IDENTITY CASCADE',
    );

    const team = await prisma.team.create({ data: { name: 'QA Test Team' } });
    teamId = team.id;

    const emp = await prisma.employee.create({
      data: {
        teamId,
        name: 'Test Employee',
        email: 'emp@test.local',
        passwordHash: 'hashed-test-password',
        role: Role.EMPLOYEE,
      },
    });
    empId = emp.id;

    const mgr = await prisma.employee.create({
      data: {
        teamId,
        name: 'Test Manager',
        email: 'mgr@test.local',
        passwordHash: 'hashed-test-password',
        role: Role.MANAGER,
      },
    });
    mgrId = mgr.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('stores all timestamp columns as PostgreSQL timestamptz', async () => {
    const rows = await prisma.$queryRaw<
      Array<{ table_name: string; column_name: string; data_type: string }>
    >`
      SELECT table_name, column_name, data_type
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name IN ('Team', 'Employee', 'AttendanceSession', 'Break', 'CorrectionRequest', 'AuditEvent')
        AND (column_name LIKE '%Start%' OR column_name LIKE '%End%' OR column_name IN ('start', 'end', 'createdAt', 'reviewedAt'))
    `;

    expect(rows.length).toBeGreaterThanOrEqual(10);
    for (const row of rows) {
      expect(row.data_type).toBe('timestamp with time zone');
    }
  });

  it('enforces at most one open attendance session per employee under independent concurrent connections', async () => {
    const t1 = new Date('2026-12-20T04:00:00.000Z');
    const t2 = new Date('2026-12-20T04:05:00.000Z');

    const clientA = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    const clientB = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await Promise.all([clientA.$connect(), clientB.$connect()]);

    try {
      const results = await Promise.allSettled([
        clientA.attendanceSession.create({
          data: {
            employeeId: empId,
            originalStart: t1,
            currentStart: t1,
          },
        }),
        clientB.attendanceSession.create({
          data: {
            employeeId: empId,
            originalStart: t2,
            currentStart: t2,
          },
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const openCount = await prisma.attendanceSession.count({
        where: { employeeId: empId, currentEnd: null },
      });
      expect(openCount).toBe(1);
    } finally {
      await Promise.all([clientA.$disconnect(), clientB.$disconnect()]);
    }
  });

  it('enforces at most one open break per attendance session', async () => {
    const session = await prisma.attendanceSession.create({
      data: {
        employeeId: empId,
        originalStart: new Date('2026-12-20T04:00:00.000Z'),
        currentStart: new Date('2026-12-20T04:00:00.000Z'),
      },
    });

    await prisma.break.create({
      data: {
        sessionId: session.id,
        start: new Date('2026-12-20T06:00:00.000Z'),
      },
    });

    await expect(
      prisma.break.create({
        data: {
          sessionId: session.id,
          start: new Date('2026-12-20T06:10:00.000Z'),
        },
      }),
    ).rejects.toThrow();

    const breakCount = await prisma.break.count({ where: { sessionId: session.id } });
    expect(breakCount).toBe(1);
  });

  it('rejects negative attendance duration and zero/negative break duration', async () => {
    const start = new Date('2026-12-20T09:00:00.000Z');
    const beforeStart = new Date('2026-12-20T08:00:00.000Z');

    await expect(
      prisma.attendanceSession.create({
        data: {
          employeeId: empId,
          originalStart: start,
          originalEnd: beforeStart,
          currentStart: start,
          currentEnd: beforeStart,
        },
      }),
    ).rejects.toThrow();

    const validSession = await prisma.attendanceSession.create({
      data: {
        employeeId: empId,
        originalStart: start,
        currentStart: start,
      },
    });

    await expect(
      prisma.break.create({
        data: {
          sessionId: validSession.id,
          start: new Date('2026-12-20T10:00:00.000Z'),
          end: new Date('2026-12-20T10:00:00.000Z'),
        },
      }),
    ).rejects.toThrow();
  });

  it('rejects overlapping attendance sessions and overlapping breaks via exclusion constraints', async () => {
    const s1 = await prisma.attendanceSession.create({
      data: {
        employeeId: empId,
        originalStart: new Date('2026-12-20T04:00:00.000Z'),
        originalEnd: new Date('2026-12-20T12:00:00.000Z'),
        currentStart: new Date('2026-12-20T04:00:00.000Z'),
        currentEnd: new Date('2026-12-20T12:00:00.000Z'),
      },
    });

    await expect(
      prisma.attendanceSession.create({
        data: {
          employeeId: empId,
          originalStart: new Date('2026-12-20T11:00:00.000Z'),
          originalEnd: new Date('2026-12-20T14:00:00.000Z'),
          currentStart: new Date('2026-12-20T11:00:00.000Z'),
          currentEnd: new Date('2026-12-20T14:00:00.000Z'),
        },
      }),
    ).rejects.toThrow();

    await prisma.break.create({
      data: {
        sessionId: s1.id,
        start: new Date('2026-12-20T06:00:00.000Z'),
        end: new Date('2026-12-20T06:30:00.000Z'),
      },
    });

    await expect(
      prisma.break.create({
        data: {
          sessionId: s1.id,
          start: new Date('2026-12-20T06:15:00.000Z'),
          end: new Date('2026-12-20T06:45:00.000Z'),
        },
      }),
    ).rejects.toThrow();
  });

  it('enforces one pending correction per session and prevents self-review', async () => {
    const start = new Date('2026-12-20T04:00:00.000Z');
    const end = new Date('2026-12-20T12:00:00.000Z');
    const session = await prisma.attendanceSession.create({
      data: {
        employeeId: empId,
        originalStart: start,
        originalEnd: end,
        currentStart: start,
        currentEnd: end,
      },
    });

    await prisma.correctionRequest.create({
      data: {
        sessionId: session.id,
        requesterId: empId,
        baseVersion: 1,
        beforeStart: start,
        beforeEnd: end,
        proposedStart: start,
        proposedEnd: new Date('2026-12-20T12:30:00.000Z'),
        reason: 'Missed 30m handoff',
        status: CorrectionStatus.PENDING,
      },
    });

    await expect(
      prisma.correctionRequest.create({
        data: {
          sessionId: session.id,
          requesterId: empId,
          baseVersion: 1,
          beforeStart: start,
          beforeEnd: end,
          proposedStart: start,
          proposedEnd: new Date('2026-12-20T13:00:00.000Z'),
          reason: 'Duplicate pending request',
          status: CorrectionStatus.PENDING,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.correctionRequest.create({
        data: {
          sessionId: session.id,
          requesterId: mgrId,
          baseVersion: 1,
          beforeStart: start,
          beforeEnd: end,
          proposedStart: start,
          proposedEnd: new Date('2026-12-20T12:30:00.000Z'),
          reason: 'Self approval attempt',
          status: CorrectionStatus.APPROVED,
          reviewerId: mgrId,
          reviewedAt: new Date(),
        },
      }),
    ).rejects.toThrow();
  });

  it('protects original timestamps from mutation and keeps AuditEvent append-only', async () => {
    const start = new Date('2026-12-20T04:00:00.000Z');
    const session = await prisma.attendanceSession.create({
      data: {
        employeeId: empId,
        originalStart: start,
        originalEnd: null,
        currentStart: start,
        currentEnd: null,
      },
    });

    // Setting originalEnd once from NULL is allowed (actual clock-out)
    const clockOut = new Date('2026-12-20T12:00:00.000Z');
    await prisma.attendanceSession.update({
      where: { id: session.id },
      data: { originalEnd: clockOut, currentEnd: clockOut },
    });

    // Overwriting originalStart or originalEnd afterwards is blocked by trigger
    await expect(
      prisma.attendanceSession.update({
        where: { id: session.id },
        data: { originalStart: new Date('2026-12-20T03:30:00.000Z') },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.attendanceSession.update({
        where: { id: session.id },
        data: { originalEnd: new Date('2026-12-20T12:30:00.000Z') },
      }),
    ).rejects.toThrow();

    const audit = await prisma.auditEvent.create({
      data: {
        actorId: empId,
        sessionId: session.id,
        action: 'CLOCK_OUT',
        before: { currentEnd: null },
        after: { currentEnd: clockOut.toISOString() },
      },
    });

    await expect(
      prisma.auditEvent.update({
        where: { id: audit.id },
        data: { action: 'TAMPERED' },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.auditEvent.delete({
        where: { id: audit.id },
      }),
    ).rejects.toThrow();
  });

  it('prevents deleting teams or employees with attendance history and rolls back failed transactions cleanly', async () => {
    await prisma.attendanceSession.create({
      data: {
        employeeId: empId,
        originalStart: new Date('2026-12-20T04:00:00.000Z'),
        currentStart: new Date('2026-12-20T04:00:00.000Z'),
      },
    });

    await expect(prisma.team.delete({ where: { id: teamId } })).rejects.toThrow();
    await expect(prisma.employee.delete({ where: { id: empId } })).rejects.toThrow();

    // Transaction rollback leaves no partial changes
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.team.create({ data: { name: 'Rolled Back Team' } });
        await tx.attendanceSession.create({
          data: {
            employeeId: empId,
            originalStart: new Date('2026-12-20T05:00:00.000Z'),
            currentStart: new Date('2026-12-20T05:00:00.000Z'),
          },
        });
      }),
    ).rejects.toThrow();

    const rolledBackTeam = await prisma.team.findUnique({ where: { name: 'Rolled Back Team' } });
    expect(rolledBackTeam).toBeNull();
  });

  it('allows adjacent half-open attendance intervals and adjacent breaks, and rejects overlapping corrected intervals', async () => {
    const s1 = await prisma.attendanceSession.create({
      data: {
        employeeId: empId,
        originalStart: new Date('2026-12-20T04:00:00.000Z'),
        originalEnd: new Date('2026-12-20T08:00:00.000Z'),
        currentStart: new Date('2026-12-20T04:00:00.000Z'),
        currentEnd: new Date('2026-12-20T08:00:00.000Z'),
      },
    });

    // Adjacent session [08:00, 12:00) must succeed
    const s2 = await prisma.attendanceSession.create({
      data: {
        employeeId: empId,
        originalStart: new Date('2026-12-20T08:00:00.000Z'),
        originalEnd: new Date('2026-12-20T12:00:00.000Z'),
        currentStart: new Date('2026-12-20T08:00:00.000Z'),
        currentEnd: new Date('2026-12-20T12:00:00.000Z'),
      },
    });

    // Adjacent breaks [05:00, 05:15) and [05:15, 05:30) must succeed
    await prisma.break.create({
      data: {
        sessionId: s1.id,
        start: new Date('2026-12-20T05:00:00.000Z'),
        end: new Date('2026-12-20T05:15:00.000Z'),
      },
    });
    await prisma.break.create({
      data: {
        sessionId: s1.id,
        start: new Date('2026-12-20T05:15:00.000Z'),
        end: new Date('2026-12-20T05:30:00.000Z'),
      },
    });

    // Updating s1 currentEnd to overlap s2 must fail
    await expect(
      prisma.attendanceSession.update({
        where: { id: s1.id },
        data: { currentEnd: new Date('2026-12-20T09:00:00.000Z'), version: 2 },
      }),
    ).rejects.toThrow();

    const s1After = await prisma.attendanceSession.findUniqueOrThrow({ where: { id: s1.id } });
    expect(s1After.currentEnd?.toISOString()).toBe('2026-12-20T08:00:00.000Z');
    expect(s2.id).toBeDefined();
  });

  it('rejects invalid review-state combinations and preserves originalEnd NULL when correcting missing clock-out', async () => {
    const start = new Date('2026-12-20T04:00:00.000Z');
    const session = await prisma.attendanceSession.create({
      data: {
        employeeId: empId,
        originalStart: start,
        originalEnd: null,
        currentStart: start,
        currentEnd: null,
      },
    });

    // PENDING with reviewerId must fail
    await expect(
      prisma.correctionRequest.create({
        data: {
          sessionId: session.id,
          requesterId: empId,
          baseVersion: 1,
          beforeStart: start,
          beforeEnd: null,
          proposedStart: start,
          proposedEnd: new Date('2026-12-20T12:00:00.000Z'),
          reason: 'Invalid pending with reviewer',
          status: CorrectionStatus.PENDING,
          reviewerId: mgrId,
        },
      }),
    ).rejects.toThrow();

    // APPROVED without reviewerId/reviewedAt must fail
    await expect(
      prisma.correctionRequest.create({
        data: {
          sessionId: session.id,
          requesterId: empId,
          baseVersion: 1,
          beforeStart: start,
          beforeEnd: null,
          proposedStart: start,
          proposedEnd: new Date('2026-12-20T12:00:00.000Z'),
          reason: 'Invalid approved without reviewer',
          status: CorrectionStatus.APPROVED,
        },
      }),
    ).rejects.toThrow();

    // Approving a missing-clock-out correction updates currentEnd only, keeping originalEnd NULL
    const correctedEnd = new Date('2026-12-20T12:00:00.000Z');
    const updated = await prisma.attendanceSession.update({
      where: { id: session.id },
      data: { currentEnd: correctedEnd, version: 2 },
    });
    expect(updated.originalEnd).toBeNull();
    expect(updated.currentEnd?.toISOString()).toBe(correctedEnd.toISOString());
    expect(updated.version).toBe(2);
  });
});
