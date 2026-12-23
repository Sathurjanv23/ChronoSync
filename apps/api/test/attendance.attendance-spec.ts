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
  private currentTime = new Date('2026-12-20T03:30:00.000Z'); // 09:00 Asia/Colombo

  setColombo(isoLocal: string): void {
    this.currentTime = DateTime.fromISO(isoLocal, { zone: 'Asia/Colombo' }).toUTC().toJSDate();
  }

  override now(): Date {
    return new Date(this.currentTime.getTime());
  }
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

describe('Transactional Attendance Engine (ATT-01 .. ATT-24)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const testClock = new MutableTestClock();

  let engTeamId: string;
  let emp1Id: string;
  let emp2Id: string;
  let emp1Cookie: string;
  let emp2Cookie: string;
  let mgrCookie: string;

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
      throw new Error(`Refusing to run attendance tests against non-test DB "${dbName}"`);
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
          LOGIN_RATE_LIMIT_MAX: '100',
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

    const eng = await prisma.team.create({ data: { name: 'Engineering' } });
    engTeamId = eng.id;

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
        teamId: engTeamId,
        name: 'Amaya Fernando',
        email: 'amaya.emp@chronosync.demo',
        passwordHash: hash,
        role: Role.EMPLOYEE,
      },
    });
    emp2Id = emp2.id;

    await prisma.employee.create({
      data: {
        teamId: engTeamId,
        name: 'Nadia Perera',
        email: 'nadia.manager@chronosync.demo',
        passwordHash: hash,
        role: Role.MANAGER,
      },
    });

    emp1Cookie = await loginAs('kasun.emp@chronosync.demo');
    emp2Cookie = await loginAs('amaya.emp@chronosync.demo');
    mgrCookie = await loginAs('nadia.manager@chronosync.demo');
    testClock.setColombo('2026-12-20T09:00:00');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
  });

  it('ATT-01, ATT-02, ATT-22: Valid clock-in creates 1 open session + 1 audit event; duplicate rejected with 409', async () => {
    const res = await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);

    expect(res.body.state).toBe('WORKING');
    expect(res.body.originalStart).toBe(res.body.currentStart);

    const dup = await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);

    expect(dup.body.code).toBe('ACTIVE_SESSION_EXISTS');

    const sessions = await prisma.attendanceSession.findMany({ where: { employeeId: emp1Id } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0].originalEnd).toBeNull();
    expect(sessions[0].currentEnd).toBeNull();

    const audits = await prisma.auditEvent.findMany({ where: { sessionId: sessions[0].id } });
    expect(audits).toHaveLength(1);
    expect(audits[0].action).toBe('CLOCK_IN');
  });

  it('ATT-03: Concurrent clock-in requests produce exactly 1 success, 1 conflict, and 1 session', async () => {
    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/attendance/clock-in')
        .set('Cookie', emp1Cookie)
        .set('Origin', 'http://localhost:3000')
        .send({}),
      request(app.getHttpServer())
        .post('/attendance/clock-in')
        .set('Cookie', emp1Cookie)
        .set('Origin', 'http://localhost:3000')
        .send({}),
    ]);

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409]);

    const sessions = await prisma.attendanceSession.findMany({ where: { employeeId: emp1Id } });
    expect(sessions).toHaveLength(1);

    const audits = await prisma.auditEvent.findMany({ where: { actorId: emp1Id } });
    expect(audits).toHaveLength(1);
  });

  it('ATT-04, ATT-07: Clock-out and break-end while IDLE are rejected with 409', async () => {
    const co = await request(app.getHttpServer())
      .post('/attendance/clock-out')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);
    expect(co.body.code).toBe('NO_ACTIVE_SESSION');

    const be = await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);
    expect(be.body.code).toBe('NO_ACTIVE_SESSION');
  });

  it('ATT-05, ATT-06, ATT-08, ATT-09, ATT-19, ATT-20: Break lifecycle, open-break clock-out rejection, and state transitions', async () => {
    const idle = await request(app.getHttpServer())
      .get('/attendance/active')
      .set('Cookie', emp1Cookie)
      .expect(200);
    expect(idle.body.state).toBe('IDLE');

    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);

    // No active break yet -> break-end rejected
    const noBrk = await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);
    expect(noBrk.body.code).toBe('NO_ACTIVE_BREAK');

    const breaksBeforeStart = await prisma.break.count();
    const auditsBeforeBreak = await prisma.auditEvent.count({ where: { actorId: emp1Id } });
    expect(breaksBeforeStart).toBe(0);
    expect(auditsBeforeBreak).toBe(1);

    testClock.setColombo('2026-12-20T12:00:00');
    const brkStart = await request(app.getHttpServer())
      .post('/attendance/break-start')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    expect(brkStart.body.state).toBe('ON_BREAK');

    // Duplicate break start rejected
    const dupBrk = await request(app.getHttpServer())
      .post('/attendance/break-start')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);
    expect(dupBrk.body.code).toBe('ACTIVE_BREAK_EXISTS');

    // Clock-out during open break rejected with unchanged state
    const coOpenBrk = await request(app.getHttpServer())
      .post('/attendance/clock-out')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);
    expect(coOpenBrk.body.code).toBe('BREAK_MUST_END_BEFORE_CLOCK_OUT');

    // Controlled failure: break-end at same timestamp (not strictly after start) rolls back cleanly
    const badEnd = await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(400);
    expect(badEnd.body.code).toBe('INVALID_TIME_INTERVAL');

    const breaksBeforeValidEnd = await prisma.break.findMany({
      where: { session: { employeeId: emp1Id } },
    });
    expect(breaksBeforeValidEnd).toHaveLength(1);
    expect(breaksBeforeValidEnd[0].end).toBeNull();

    testClock.setColombo('2026-12-20T12:30:00');
    const brkEnd = await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    expect(brkEnd.body.state).toBe('WORKING');
    expect(brkEnd.body.completedBreakMinutes).toBe(30);
  });

  it('ATT-10, ATT-11, ATT-12, ATT-22: 09:00-17:00 minus 30m break = 450m, preserves originalStart, repeated clock-out rejected', async () => {
    testClock.setColombo('2026-12-20T09:00:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);

    testClock.setColombo('2026-12-20T12:00:00');
    await request(app.getHttpServer())
      .post('/attendance/break-start')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    testClock.setColombo('2026-12-20T12:30:00');
    await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    testClock.setColombo('2026-12-20T17:00:00');
    const co = await request(app.getHttpServer())
      .post('/attendance/clock-out')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    expect(co.body.workedMinutes).toBe(450);
    expect(co.body.breakMinutes).toBe(30);
    expect(co.body.version).toBe(4);
    expect(co.body.state).toBe('IDLE');

    await request(app.getHttpServer())
      .post('/attendance/clock-out')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);

    const audits = await prisma.auditEvent.findMany({
      where: { sessionId: co.body.sessionId },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((a) => a.action)).toEqual([
      'CLOCK_IN',
      'BREAK_START',
      'BREAK_END',
      'CLOCK_OUT',
    ]);
  });

  it('ATT-13, ATT-14, ATT-15, ATT-21, ATT-24: Overnight 240m, multi-break 480m, null missing clock-out, overdue warning, and history filters', async () => {
    // Overnight 22:00-02:00 = 240m assigned to 2026-12-15
    testClock.setColombo('2026-12-15T22:00:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);
    testClock.setColombo('2026-12-16T02:00:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-out')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    // Multi-break 09:00-18:00 minus 15m and 45m = 480m on 2026-12-16
    testClock.setColombo('2026-12-16T09:00:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);
    testClock.setColombo('2026-12-16T11:00:00');
    await request(app.getHttpServer())
      .post('/attendance/break-start')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    testClock.setColombo('2026-12-16T11:15:00');
    await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    testClock.setColombo('2026-12-16T13:00:00');
    await request(app.getHttpServer())
      .post('/attendance/break-start')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    testClock.setColombo('2026-12-16T13:45:00');
    await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    testClock.setColombo('2026-12-16T18:00:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-out')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    // Overdue open session (>= 16h)
    testClock.setColombo('2026-12-17T08:00:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);

    // Other employee record must not appear in emp1 history
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp2Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);

    testClock.setColombo('2026-12-18T02:00:00'); // 18h elapsed -> overdue warning
    const active = await request(app.getHttpServer())
      .get('/attendance/active')
      .set('Cookie', emp1Cookie)
      .expect(200);
    expect(active.body.missingClockOutWarning).toBe(true);
    expect(active.body.state).toBe('WORKING');

    const history = await request(app.getHttpServer())
      .get('/attendance/history?from=2026-12-15&to=2026-12-17&timezone=Asia/Colombo')
      .set('Cookie', emp1Cookie)
      .expect(200);

    expect(history.body.total).toBe(3);
    expect(history.body.items[0].status).toBe('OVERDUE');
    expect(history.body.items[0].workedMinutes).toBeNull();
    expect(history.body.items[1].localDate).toBe('2026-12-16');
    expect(history.body.items[1].workedMinutes).toBe(480);
    expect(history.body.items[2].localDate).toBe('2026-12-15');
    expect(history.body.items[2].workedMinutes).toBe(240);

    // Invalid timezone rejected
    await request(app.getHttpServer())
      .get('/attendance/history?timezone=Invalid/Zone')
      .set('Cookie', emp1Cookie)
      .expect(400);

    // Verify emp2Id not leaked
    expect(JSON.stringify(history.body)).not.toContain(emp2Id);
  });

  it('ATT-16, ATT-17, ATT-18: Unauthenticated 401, manager role 403, and body injection rejected 400', async () => {
    await request(app.getHttpServer()).get('/attendance/active').expect(401);
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(401);

    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', mgrCookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(403);

    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({ employeeId: emp2Id, timestamp: '2020-01-01T00:00:00.000Z' })
      .expect(400);
  });

  it('ATT-23: Concurrent break-start requests cannot create multiple open breaks', async () => {
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);

    testClock.setColombo('2026-12-20T12:00:00');
    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/attendance/break-start')
        .set('Cookie', emp1Cookie)
        .set('Origin', 'http://localhost:3000')
        .send({}),
      request(app.getHttpServer())
        .post('/attendance/break-start')
        .set('Cookie', emp1Cookie)
        .set('Origin', 'http://localhost:3000')
        .send({}),
    ]);

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409]);

    const breaks = await prisma.break.findMany({ where: { session: { employeeId: emp1Id } } });
    expect(breaks).toHaveLength(1);

    const breakAudits = await prisma.auditEvent.findMany({
      where: { actorId: emp1Id, action: 'BREAK_START' },
    });
    expect(breakAudits).toHaveLength(1);
  });

  it('Stage 04 Review: Controlled audit failure rolls back session mutation atomically', async () => {
    const prismaService = app.get(PrismaService);
    const origTx = prismaService.$transaction.bind(prismaService);
    const origDelegate = prismaService.$transaction;

    // Intercept $transaction once to force auditEvent.create to fail after attendanceSession.create
    (prismaService as unknown as { $transaction: typeof origDelegate }).$transaction = (async (
      fn: (tx: unknown) => Promise<unknown>,
      opts?: unknown,
    ) => {
      (prismaService as unknown as { $transaction: typeof origDelegate }).$transaction =
        origDelegate;
      return origTx(
        async (tx) => {
          tx.auditEvent.create = (() => {
            throw new Error('Simulated audit insert failure');
          }) as typeof tx.auditEvent.create;
          return fn(tx);
        },
        opts as Parameters<typeof origTx>[1],
      );
    }) as typeof origDelegate;

    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(500);

    const sessionsAfter = await prisma.attendanceSession.findMany({
      where: { employeeId: emp1Id },
    });
    const auditsAfter = await prisma.auditEvent.findMany({ where: { actorId: emp1Id } });
    expect(sessionsAfter).toHaveLength(0);
    expect(auditsAfter).toHaveLength(0);
  });

  it('Stage 04 Review: Repeated break-end, concurrent break-end/clock-out, backward clock, 0-minute completed, and invalid history params', async () => {
    // 1. Completed 0-minute session vs incomplete null session
    testClock.setColombo('2026-12-19T09:00:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);
    const zeroCo = await request(app.getHttpServer())
      .post('/attendance/clock-out')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    expect(zeroCo.body.workedMinutes).toBe(0);

    // 2. Start new session & break, then test backward clock and repeated break-end
    testClock.setColombo('2026-12-20T09:00:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);

    // Backward clock on break-start rejected
    testClock.setColombo('2026-12-20T08:00:00');
    await request(app.getHttpServer())
      .post('/attendance/break-start')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(400);

    testClock.setColombo('2026-12-20T10:00:00');
    await request(app.getHttpServer())
      .post('/attendance/break-start')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    testClock.setColombo('2026-12-20T10:15:00');
    await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    // Repeated break-end rejected
    const repBe = await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(409);
    expect(repBe.body.code).toBe('NO_ACTIVE_BREAK');

    // Backward clock on clock-out rejected
    testClock.setColombo('2026-12-20T08:30:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-out')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(400);

    // 3. Concurrent break-end and clock-out on ON_BREAK session
    testClock.setColombo('2026-12-20T11:00:00');
    await request(app.getHttpServer())
      .post('/attendance/break-start')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    testClock.setColombo('2026-12-20T11:30:00');
    const [beRes, coRes] = await Promise.all([
      request(app.getHttpServer())
        .post('/attendance/break-end')
        .set('Cookie', emp1Cookie)
        .set('Origin', 'http://localhost:3000')
        .send({}),
      request(app.getHttpServer())
        .post('/attendance/clock-out')
        .set('Cookie', emp1Cookie)
        .set('Origin', 'http://localhost:3000')
        .send({}),
    ]);

    expect(beRes.status).toBe(200);
    expect([200, 409]).toContain(coRes.status);

    // 4. Invalid date range and excessive pagination rejected
    await request(app.getHttpServer())
      .get('/attendance/history?from=2026-12-25&to=2026-12-20')
      .set('Cookie', emp1Cookie)
      .expect(400);
    await request(app.getHttpServer())
      .get('/attendance/history?pageSize=101')
      .set('Cookie', emp1Cookie)
      .expect(400);
    await request(app.getHttpServer())
      .get('/attendance/history?page=0')
      .set('Cookie', emp1Cookie)
      .expect(400);
  });

  it('Stage 07 Review: GET /attendance/active exposes exact millisecond durations for 90-second breaks', async () => {
    // Clean up any open session from previous test
    const activeBefore = await request(app.getHttpServer())
      .get('/attendance/active')
      .set('Cookie', emp1Cookie)
      .expect(200);
    if (activeBefore.body.state !== 'IDLE') {
      testClock.setColombo('2026-12-20T12:00:00');
      await request(app.getHttpServer())
        .post('/attendance/clock-out')
        .set('Cookie', emp1Cookie)
        .set('Origin', 'http://localhost:3000')
        .send({})
        .expect(200);
    }

    testClock.setColombo('2026-12-21T09:00:00');
    await request(app.getHttpServer())
      .post('/attendance/clock-in')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(201);

    testClock.setColombo('2026-12-21T09:02:00');
    await request(app.getHttpServer())
      .post('/attendance/break-start')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    // During active break at 09:03:00 (60s into break): net stays paused at 120s (120_000 ms)
    testClock.setColombo('2026-12-21T09:03:00');
    const duringBreak = await request(app.getHttpServer())
      .get('/attendance/active')
      .set('Cookie', emp1Cookie)
      .expect(200);
    expect(duringBreak.body.state).toBe('ON_BREAK');
    expect(duringBreak.body.provisionalNetMilliseconds).toBe(120_000);
    expect(duringBreak.body.provisionalElapsedMilliseconds).toBe(180_000);

    // End 90-second break at 09:03:30
    testClock.setColombo('2026-12-21T09:03:30');
    const afterBreak = await request(app.getHttpServer())
      .post('/attendance/break-end')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    expect(afterBreak.body.state).toBe('WORKING');
    expect(afterBreak.body.completedBreakMilliseconds).toBe(90_000);
    expect(afterBreak.body.completedBreakMinutes).toBe(1);
    expect(afterBreak.body.provisionalNetMilliseconds).toBe(120_000);
    expect(afterBreak.body.provisionalElapsedMilliseconds).toBe(210_000);

    // Finalize at 09:05:00 -> 300_000ms - 90_000ms = 210_000ms -> floor(3.5m) = 3 minutes
    testClock.setColombo('2026-12-21T09:05:00');
    const coRes = await request(app.getHttpServer())
      .post('/attendance/clock-out')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);
    expect(coRes.body.workedMinutes).toBe(3);
  });
});
