import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ClockService } from '../src/common/clock/clock.service';
import { PrismaService } from '../src/prisma/prisma.service';

const TEST_JWT_SECRET = 'test-only-super-secret-jwt-signing-key-32-chars-min';
const TEST_DEMO_PASS = 'DemoPass123!';

class MutableTestClock extends ClockService {
  private currentTime = DateTime.fromISO('2026-12-20T18:00:00', { zone: 'Asia/Colombo' })
    .toUTC()
    .toJSDate();

  setColombo(isoLocal: string): void {
    this.currentTime = DateTime.fromISO(isoLocal, { zone: 'Asia/Colombo' }).toUTC().toJSDate();
  }

  override now(): Date {
    return new Date(this.currentTime.getTime());
  }
}

function colomboUtc(isoLocal: string): Date {
  return DateTime.fromISO(isoLocal, { zone: 'Asia/Colombo' }).toUTC().toJSDate();
}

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
  return 'postgresql://chronosync:chronosync@127.0.0.1:5432/chronosync_test?schema=public';
}

describe('Auditable Corrections & Reconciliation (COR-01 .. COR-28)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const testClock = new MutableTestClock();

  let engTeamId: string;
  let opsTeamId: string;
  let emp1Id: string;
  let emp2Id: string;
  let mgrEngId: string;
  let mgrOpsId: string;

  let emp1Cookie: string;
  let emp2Cookie: string;
  let mgrEngCookie: string;
  let mgrOpsCookie: string;

  let session450Id: string;
  let missingEndSessionId: string;

  async function loginAs(email: string): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email, password: TEST_DEMO_PASS })
      .expect(200);
    return res.headers['set-cookie'][0];
  }

  beforeAll(async () => {
    const testDbUrl = resolveTestDatabaseUrl();
    const dbName = new URL(testDbUrl).pathname.replace(/^\//, '');
    if (!dbName.endsWith('_test')) {
      throw new Error(`Refusing to run correction tests against non-test DB "${dbName}"`);
    }

    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = testDbUrl;
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    process.env.CORS_ORIGIN = 'http://localhost:3000';
    process.env.SWAGGER_ENABLED = 'false';

    prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await prisma.$connect();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ClockService)
      .useValue(testClock)
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          ...process.env,
          LOGIN_RATE_LIMIT_MAX: '200',
          LOGIN_RATE_LIMIT_TTL_MS: '60000',
          DEFAULT_TIMEZONE: 'Asia/Colombo',
          MISSING_CLOCKOUT_HOURS: '16',
        }),
      )
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "AuditEvent", "CorrectionRequest", "Break", "AttendanceSession", "Employee", "Team" RESTART IDENTITY CASCADE',
    );
    testClock.setColombo('2026-12-20T18:00:00');

    const eng = await prisma.team.create({ data: { name: 'Engineering' } });
    const ops = await prisma.team.create({ data: { name: 'Operations' } });
    engTeamId = eng.id;
    opsTeamId = ops.id;

    const hash = await bcrypt.hash(TEST_DEMO_PASS, 10);
    const emp1 = await prisma.employee.create({
      data: {
        teamId: engTeamId,
        name: 'Kasun Silva',
        email: 'kasun.emp@chronosync.demo',
        passwordHash: hash,
        role: Role.EMPLOYEE,
      },
    });
    emp1Id = emp1.id;

    const emp2 = await prisma.employee.create({
      data: {
        teamId: opsTeamId,
        name: 'Tharindu Bandara',
        email: 'tharindu.emp@chronosync.demo',
        passwordHash: hash,
        role: Role.EMPLOYEE,
      },
    });
    emp2Id = emp2.id;

    const mgrEng = await prisma.employee.create({
      data: {
        teamId: engTeamId,
        name: 'Nadia Perera',
        email: 'nadia.manager@chronosync.demo',
        passwordHash: hash,
        role: Role.MANAGER,
      },
    });
    mgrEngId = mgrEng.id;

    const mgrOps = await prisma.employee.create({
      data: {
        teamId: opsTeamId,
        name: 'Rohan Wijesinghe',
        email: 'rohan.manager@chronosync.demo',
        passwordHash: hash,
        role: Role.MANAGER,
      },
    });
    mgrOpsId = mgrOps.id;

    // 450-minute session (09:00-17:00 minus 12:00-12:30 break)
    const s1 = await prisma.attendanceSession.create({
      data: {
        employeeId: emp1Id,
        originalStart: colomboUtc('2026-12-15T09:00:00'),
        originalEnd: colomboUtc('2026-12-15T17:00:00'),
        currentStart: colomboUtc('2026-12-15T09:00:00'),
        currentEnd: colomboUtc('2026-12-15T17:00:00'),
        version: 1,
      },
    });
    session450Id = s1.id;
    await prisma.break.create({
      data: {
        sessionId: s1.id,
        start: colomboUtc('2026-12-15T12:00:00'),
        end: colomboUtc('2026-12-15T12:30:00'),
      },
    });

    // Missing clock-out session for emp2 on 2026-12-14
    const s2 = await prisma.attendanceSession.create({
      data: {
        employeeId: emp2Id,
        originalStart: colomboUtc('2026-12-14T08:30:00'),
        originalEnd: null,
        currentStart: colomboUtc('2026-12-14T08:30:00'),
        currentEnd: null,
        version: 1,
      },
    });
    missingEndSessionId = s2.id;

    emp1Cookie = await loginAs('kasun.emp@chronosync.demo');
    emp2Cookie = await loginAs('tharindu.emp@chronosync.demo');
    mgrEngCookie = await loginAs('nadia.manager@chronosync.demo');
    mgrOpsCookie = await loginAs('rohan.manager@chronosync.demo');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
  });

  it('COR-01, COR-03, COR-11, COR-12, COR-20: Submit 450->480 correction, block duplicate, approve preserving originals, verify audit', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T17:30:00+05:30',
        reason: 'Stayed 30m extra for deployment handoff.',
      })
      .expect(201);

    expect(createRes.body.status).toBe('PENDING');
    expect(createRes.body.beforeMinutes).toBe(450);
    expect(createRes.body.proposedMinutes).toBe(480);
    expect(createRes.body.adjustmentMinutes).toBe(30);
    expect(createRes.body.baseVersion).toBe(1);

    // COR-03: Duplicate pending rejected without duplicate audit
    const dup = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T18:00:00+05:30',
        reason: 'Duplicate pending request',
      })
      .expect(409);
    expect(dup.body.code).toBe('CORRECTION_ALREADY_PENDING');

    const reqAudits = await prisma.auditEvent.findMany({
      where: { sessionId: session450Id, action: 'CORRECTION_REQUESTED' },
    });
    expect(reqAudits).toHaveLength(1);

    // COR-11 & COR-12: Approve and verify 450 -> 480 and original timestamps preserved
    const approveRes = await request(app.getHttpServer())
      .post(`/corrections/${createRes.body.id}/approve`)
      .set('Cookie', mgrEngCookie)
      .set('Origin', 'http://localhost:3000')
      .send({ reviewNote: 'Confirmed with deployment log.' })
      .expect(200);

    expect(approveRes.body.status).toBe('APPROVED');
    expect(approveRes.body.currentVersion).toBe(2);
    expect(approveRes.body.originalStart).toBe(colomboUtc('2026-12-15T09:00:00').toISOString());
    expect(approveRes.body.originalEnd).toBe(colomboUtc('2026-12-15T17:00:00').toISOString());

    const dbSession = await prisma.attendanceSession.findUniqueOrThrow({
      where: { id: session450Id },
    });
    expect(dbSession.originalEnd?.toISOString()).toBe(
      colomboUtc('2026-12-15T17:00:00').toISOString(),
    );
    expect(dbSession.currentEnd?.toISOString()).toBe(
      colomboUtc('2026-12-15T17:30:00').toISOString(),
    );
    expect(dbSession.version).toBe(2);

    // COR-20: Audit history
    const auditRes = await request(app.getHttpServer())
      .get(`/attendance/${session450Id}/audit`)
      .set('Cookie', emp1Cookie)
      .expect(200);
    expect(auditRes.body.events.map((e: { action: string }) => e.action)).toEqual([
      'CORRECTION_REQUESTED',
      'CORRECTION_APPROVED',
    ]);
  });

  it('COR-02, COR-04, COR-05, COR-06, COR-23, COR-25: Ownership, invalid intervals, overlaps, break enclosure, bad payloads, unauthenticated', async () => {
    // COR-25
    await request(app.getHttpServer()).get('/corrections').expect(401);

    // COR-02: Other employee session
    await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp2Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T17:30:00+05:30',
        reason: 'Cross-employee attempt',
      })
      .expect(403);

    // COR-23: Missing reason, ambiguous timestamp without offset, privilege injection
    await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T17:30:00', // missing offset
        reason: 'Valid reason',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T17:30:00+05:30',
        reason: 'Valid reason',
        requesterId: emp2Id,
      })
      .expect(400);

    // COR-04: Negative interval and future timestamp
    await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedStart: '2026-12-15T18:00:00+05:30',
        proposedEnd: '2026-12-15T17:00:00+05:30',
        reason: 'Negative duration',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-25T17:00:00+05:30', // future relative to Dec 20 clock
        reason: 'Future timestamp',
      })
      .expect(400);

    // COR-06: Proposed interval excludes 12:00-12:30 break
    const brkConflict = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedStart: '2026-12-15T12:15:00+05:30',
        reason: 'Excludes break start',
      })
      .expect(409);
    expect(brkConflict.body.code).toBe('CORRECTION_BREAK_CONFLICT');

    // COR-05: Overlapping another attendance session
    await prisma.attendanceSession.create({
      data: {
        employeeId: emp1Id,
        originalStart: colomboUtc('2026-12-15T18:00:00'),
        originalEnd: colomboUtc('2026-12-15T20:00:00'),
        currentStart: colomboUtc('2026-12-15T18:00:00'),
        currentEnd: colomboUtc('2026-12-15T20:00:00'),
      },
    });
    const overlap = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T19:00:00+05:30',
        reason: 'Overlaps evening session',
      })
      .expect(409);
    expect(overlap.body.code).toBe('CORRECTION_ATTENDANCE_CONFLICT');
  });

  it('COR-07, COR-08, COR-09, COR-10, COR-21, COR-22: Scoped listing, role checks, cross-team denial, historical self-review prevention', async () => {
    const c1 = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T17:30:00+05:30',
        reason: 'Engineering request',
      })
      .expect(201);

    const c2 = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp2Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: missingEndSessionId,
        proposedEnd: '2026-12-14T17:30:00+05:30',
        reason: 'Operations missing clock-out recovery',
      })
      .expect(201);

    // COR-22: Employee sees only own
    const emp1List = await request(app.getHttpServer())
      .get('/corrections')
      .set('Cookie', emp1Cookie)
      .expect(200);
    expect(emp1List.body.total).toBe(1);
    expect(emp1List.body.items[0].id).toBe(c1.body.id);

    // COR-07: Manager sees only own team
    const mgrEngList = await request(app.getHttpServer())
      .get('/corrections')
      .set('Cookie', mgrEngCookie)
      .expect(200);
    expect(mgrEngList.body.total).toBe(1);
    expect(mgrEngList.body.items[0].id).toBe(c1.body.id);

    // COR-08: Employee cannot approve/reject
    await request(app.getHttpServer())
      .post(`/corrections/${c1.body.id}/approve`)
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(403);

    // COR-09 & COR-21: Cross-team manager denied approval and audit access
    await request(app.getHttpServer())
      .post(`/corrections/${c1.body.id}/approve`)
      .set('Cookie', mgrOpsCookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .get(`/attendance/${session450Id}/audit`)
      .set('Cookie', mgrOpsCookie)
      .expect(403);

    // COR-10: Historical requester promoted to MANAGER cannot self-approve
    await prisma.employee.update({
      where: { id: emp1Id },
      data: { role: Role.MANAGER },
    });
    await request(app.getHttpServer())
      .post(`/corrections/${c1.body.id}/approve`)
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(403);

    // Verify c2 still untouched
    const c2Check = await prisma.correctionRequest.findUniqueOrThrow({ where: { id: c2.body.id } });
    expect(c2Check.status).toBe('PENDING');
    expect(mgrEngId).toBeDefined();
    expect(mgrOpsId).toBeDefined();
  });

  it('COR-13, COR-14, COR-15, COR-24: Missing clock-out keeps originalEnd NULL; reject leaves session intact; re-review blocked', async () => {
    const cMissing = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp2Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: missingEndSessionId,
        proposedEnd: '2026-12-14T16:30:00+05:30',
        reason: 'Forgot to clock out before leaving.',
      })
      .expect(201);

    expect(cMissing.body.originalMinutes).toBeNull();
    expect(cMissing.body.beforeMinutes).toBeNull();
    expect(cMissing.body.proposedMinutes).toBe(480);

    const approved = await request(app.getHttpServer())
      .post(`/corrections/${cMissing.body.id}/approve`)
      .set('Cookie', mgrOpsCookie)
      .set('Origin', 'http://localhost:3000')
      .send({ reviewNote: 'Verified exit log.' })
      .expect(200);

    expect(approved.body.originalEnd).toBeNull();
    expect(approved.body.proposedMinutes).toBe(480);

    const dbMissing = await prisma.attendanceSession.findUniqueOrThrow({
      where: { id: missingEndSessionId },
    });
    expect(dbMissing.originalEnd).toBeNull();
    expect(dbMissing.currentEnd?.toISOString()).toBe(
      colomboUtc('2026-12-14T16:30:00').toISOString(),
    );

    // COR-15 & COR-24: Re-approving or rejecting finalized request blocked
    const reApprove = await request(app.getHttpServer())
      .post(`/corrections/${cMissing.body.id}/approve`)
      .set('Cookie', mgrOpsCookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);
    expect(reApprove.body.code).toBe('CORRECTION_ALREADY_REVIEWED');

    // COR-14: Rejection leaves session unchanged
    const cReject = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T18:00:00+05:30',
        reason: 'Extra hour request',
      })
      .expect(201);

    const rejected = await request(app.getHttpServer())
      .post(`/corrections/${cReject.body.id}/reject`)
      .set('Cookie', mgrEngCookie)
      .set('Origin', 'http://localhost:3000')
      .send({ reviewNote: 'No overtime pre-approval.' })
      .expect(200);
    expect(rejected.body.status).toBe('REJECTED');

    const dbS1 = await prisma.attendanceSession.findUniqueOrThrow({ where: { id: session450Id } });
    expect(dbS1.version).toBe(1);
    expect(dbS1.currentEnd?.toISOString()).toBe(colomboUtc('2026-12-15T17:00:00').toISOString());
  });

  it('COR-16, COR-17, COR-18, COR-26, COR-27, COR-28: Concurrent approvals, stale rejection + replacement, open break guard, sequential approvals', async () => {
    const c1 = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T17:30:00+05:30',
        reason: 'First correction',
      })
      .expect(201);

    // COR-16: Concurrent duplicate approvals
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/corrections/${c1.body.id}/approve`)
        .set('Cookie', mgrEngCookie)
        .set('Origin', 'http://localhost:3000')
        .send({ reviewNote: 'Approval A' }),
      request(app.getHttpServer())
        .post(`/corrections/${c1.body.id}/approve`)
        .set('Cookie', mgrEngCookie)
        .set('Origin', 'http://localhost:3000')
        .send({ reviewNote: 'Approval B' }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);

    const appAudits = await prisma.auditEvent.findMany({
      where: { sessionId: session450Id, action: 'CORRECTION_APPROVED' },
    });
    expect(appAudits).toHaveLength(1);

    // COR-28: Second sequential correction preserves originalStart/originalEnd
    const c2 = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T17:45:00+05:30',
        reason: 'Second sequential correction',
      })
      .expect(201);

    const app2 = await request(app.getHttpServer())
      .post(`/corrections/${c2.body.id}/approve`)
      .set('Cookie', mgrEngCookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    expect(app2.body.currentVersion).toBe(3);
    expect(app2.body.originalEnd).toBe(colomboUtc('2026-12-15T17:00:00').toISOString());

    // Verify first correction (c1) historical snapshots remain unchanged (450 -> 480, +30)
    const c1After = await request(app.getHttpServer())
      .get(`/corrections/${c1.body.id}`)
      .set('Cookie', emp1Cookie)
      .expect(200);
    expect(c1After.body.beforeMinutes).toBe(450);
    expect(c1After.body.proposedMinutes).toBe(480);
    expect(c1After.body.adjustmentMinutes).toBe(30);
    expect(c1After.body.beforeEnd).toBe(colomboUtc('2026-12-15T17:00:00').toISOString());
    expect(c1After.body.proposedEnd).toBe(colomboUtc('2026-12-15T17:30:00').toISOString());

    // COR-17 & COR-26: Stale version blocks approval, manager rejects stale, employee submits replacement
    const c3 = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T18:00:00+05:30',
        reason: 'Will become stale',
      })
      .expect(201);

    await prisma.attendanceSession.update({
      where: { id: session450Id },
      data: { version: 4 },
    });

    const staleRes = await request(app.getHttpServer())
      .post(`/corrections/${c3.body.id}/approve`)
      .set('Cookie', mgrEngCookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);
    expect(staleRes.body.code).toBe('STALE_CORRECTION');

    await request(app.getHttpServer())
      .post(`/corrections/${c3.body.id}/reject`)
      .set('Cookie', mgrEngCookie)
      .set('Origin', 'http://localhost:3000')
      .send({ reviewNote: 'Superseded by newer session version.' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T18:00:00+05:30',
        reason: 'Replacement after stale rejection',
      })
      .expect(201);

    // COR-27: Open session with active break cannot be completed via correction
    await prisma.break.create({
      data: {
        sessionId: missingEndSessionId,
        start: colomboUtc('2026-12-14T10:00:00'),
        end: null,
      },
    });
    const openBrkRes = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp2Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: missingEndSessionId,
        proposedEnd: '2026-12-14T17:00:00+05:30',
        reason: 'Attempt while break is open',
      })
      .expect(409);
    expect(openBrkRes.body.code).toBe('CORRECTION_BREAK_CONFLICT');

    // Active non-overdue live session (< 16h) cannot be completed via correction
    const liveSession = await prisma.attendanceSession.create({
      data: {
        employeeId: emp1Id,
        originalStart: colomboUtc('2026-12-20T14:00:00'),
        originalEnd: null,
        currentStart: colomboUtc('2026-12-20T14:00:00'),
        currentEnd: null,
        version: 1,
      },
    });
    const liveRes = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: liveSession.id,
        proposedEnd: '2026-12-20T17:30:00+05:30',
        reason: 'Attempt to complete active non-overdue shift',
      })
      .expect(409);
    expect(liveRes.body.code).toBe('CORRECTION_ATTENDANCE_CONFLICT');
  });

  it('Stage 05 Review: Concurrent approve and reject on the same pending correction yields one terminal decision', async () => {
    const c = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T17:30:00+05:30',
        reason: 'Concurrent approve vs reject test',
      })
      .expect(201);

    const [appRes, rejRes] = await Promise.all([
      request(app.getHttpServer())
        .post(`/corrections/${c.body.id}/approve`)
        .set('Cookie', mgrEngCookie)
        .set('Origin', 'http://localhost:3000')
        .send({ reviewNote: 'Approve wins' }),
      request(app.getHttpServer())
        .post(`/corrections/${c.body.id}/reject`)
        .set('Cookie', mgrEngCookie)
        .set('Origin', 'http://localhost:3000')
        .send({ reviewNote: 'Reject wins' }),
    ]);

    expect([appRes.status, rejRes.status].sort()).toEqual([200, 409]);

    const dbCorr = await prisma.correctionRequest.findUniqueOrThrow({ where: { id: c.body.id } });
    const dbSess = await prisma.attendanceSession.findUniqueOrThrow({
      where: { id: session450Id },
    });
    const decisionAudits = await prisma.auditEvent.findMany({
      where: {
        correctionId: c.body.id,
        action: { in: ['CORRECTION_APPROVED', 'CORRECTION_REJECTED'] },
      },
    });
    expect(decisionAudits).toHaveLength(1);

    if (dbCorr.status === 'APPROVED') {
      expect(dbSess.version).toBe(2);
      expect(dbSess.currentEnd?.toISOString()).toBe(
        colomboUtc('2026-12-15T17:30:00').toISOString(),
      );
      expect(decisionAudits[0].action).toBe('CORRECTION_APPROVED');
    } else {
      expect(dbCorr.status).toBe('REJECTED');
      expect(dbSess.version).toBe(1);
      expect(dbSess.currentEnd?.toISOString()).toBe(
        colomboUtc('2026-12-15T17:00:00').toISOString(),
      );
      expect(decisionAudits[0].action).toBe('CORRECTION_REJECTED');
    }
  });

  it('COR-19: Forced audit-write failure inside approval transaction rolls back all changes', async () => {
    const c1 = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: session450Id,
        proposedEnd: '2026-12-15T17:30:00+05:30',
        reason: 'Rollback test correction',
      })
      .expect(201);

    const prismaService = app.get(PrismaService);
    const origTx = prismaService.$transaction.bind(prismaService);
    const origDelegate = prismaService.$transaction;

    (prismaService as unknown as { $transaction: typeof origDelegate }).$transaction = (async (
      fn: (tx: unknown) => Promise<unknown>,
      opts?: unknown,
    ) => {
      (prismaService as unknown as { $transaction: typeof origDelegate }).$transaction =
        origDelegate;
      return origTx(
        async (tx) => {
          tx.auditEvent.create = (() => {
            throw new Error('Simulated correction audit failure');
          }) as typeof tx.auditEvent.create;
          return fn(tx);
        },
        opts as Parameters<typeof origTx>[1],
      );
    }) as typeof origDelegate;

    await request(app.getHttpServer())
      .post(`/corrections/${c1.body.id}/approve`)
      .set('Cookie', mgrEngCookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(500);

    const dbCorr = await prisma.correctionRequest.findUniqueOrThrow({ where: { id: c1.body.id } });
    const dbSess = await prisma.attendanceSession.findUniqueOrThrow({
      where: { id: session450Id },
    });
    const appAudits = await prisma.auditEvent.findMany({
      where: { sessionId: session450Id, action: 'CORRECTION_APPROVED' },
    });

    expect(dbCorr.status).toBe('PENDING');
    expect(dbSess.version).toBe(1);
    expect(dbSess.currentEnd?.toISOString()).toBe(colomboUtc('2026-12-15T17:00:00').toISOString());
    expect(appAudits).toHaveLength(0);
  });
});
