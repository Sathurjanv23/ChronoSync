import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { CorrectionStatus, PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { ClockService } from '../src/common/clock/clock.service';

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

/**
 * Independent RFC 4180 CSV parser for test verification (handles quoted commas,
 * doubled quotes, and embedded newlines).
 */
function parseRfc4180Csv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      cell += ch;
      i += 1;
    } else {
      if (ch === '"') {
        inQuotes = true;
        i += 1;
      } else if (ch === ',') {
        row.push(cell);
        cell = '';
        i += 1;
      } else if (ch === '\r' && input[i + 1] === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i += 2;
      } else if (ch === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i += 1;
      } else {
        cell += ch;
        i += 1;
      }
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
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

describe('Time-Zone Aware Attendance Reporting & Secure CSV Export (REP-01 .. REP-30)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const testClock = new MutableTestClock();

  let engTeamId: string;
  let opsTeamId: string;
  let emp1Id: string;
  let emp2Id: string;
  let empOpsId: string;
  let mgrEngId: string;

  let emp1Cookie: string;
  let mgrEngCookie: string;
  let mgrOpsCookie: string;

  let normal450SessionId: string;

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
      throw new Error(`Refusing to run report tests against non-test DB "${dbName}"`);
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
          EXPORT_MAX_ROWS: '20',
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
        teamId: engTeamId,
        name: '=HYPERLINK("http://evil.example","Amaya")', // Formula-injection test name + Unicode/quotes
        email: 'amaya.emp@chronosync.demo',
        passwordHash: hash,
        role: Role.EMPLOYEE,
      },
    });
    emp2Id = emp2.id;

    const empOps = await prisma.employee.create({
      data: {
        teamId: opsTeamId,
        name: 'Tharindu, "Ops"\nUser',
        email: 'tharindu.emp@chronosync.demo',
        passwordHash: hash,
        role: Role.EMPLOYEE,
      },
    });
    empOpsId = empOps.id;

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

    await prisma.employee.create({
      data: {
        teamId: opsTeamId,
        name: 'Rohan Wijesinghe',
        email: 'rohan.manager@chronosync.demo',
        passwordHash: hash,
        role: Role.MANAGER,
      },
    });

    // 1. emp1: Normal 09:00-17:00 minus 30m break = 450m (2026-12-15)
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
    normal450SessionId = s1.id;
    await prisma.break.create({
      data: {
        sessionId: s1.id,
        start: colomboUtc('2026-12-15T12:00:00'),
        end: colomboUtc('2026-12-15T12:30:00'),
      },
    });

    // 2. emp1: Completed 0-minute session on 2026-12-16 (distinguishable from incomplete)
    await prisma.attendanceSession.create({
      data: {
        employeeId: emp1Id,
        originalStart: colomboUtc('2026-12-16T09:00:00'),
        originalEnd: colomboUtc('2026-12-16T09:00:00'),
        currentStart: colomboUtc('2026-12-16T09:00:00'),
        currentEnd: colomboUtc('2026-12-16T09:00:00'),
        version: 1,
      },
    });

    // 3. emp2: Overnight 22:00-02:00 = 240m (2026-12-15 local start date)
    await prisma.attendanceSession.create({
      data: {
        employeeId: emp2Id,
        originalStart: colomboUtc('2026-12-15T22:00:00'),
        originalEnd: colomboUtc('2026-12-16T02:00:00'),
        currentStart: colomboUtc('2026-12-15T22:00:00'),
        currentEnd: colomboUtc('2026-12-16T02:00:00'),
        version: 1,
      },
    });

    // 4. emp2: Overdue missing clock-out (2026-12-17, null workedMinutes, after overnight ends 2026-12-16 02:00)
    await prisma.attendanceSession.create({
      data: {
        employeeId: emp2Id,
        originalStart: colomboUtc('2026-12-17T08:30:00'),
        originalEnd: null,
        currentStart: colomboUtc('2026-12-17T08:30:00'),
        currentEnd: null,
        version: 1,
      },
    });

    // 5. empOps (other team): Multi-break 480m session (must never appear in Engineering reports)
    const sOps = await prisma.attendanceSession.create({
      data: {
        employeeId: empOpsId,
        originalStart: colomboUtc('2026-12-15T09:00:00'),
        originalEnd: colomboUtc('2026-12-15T18:00:00'),
        currentStart: colomboUtc('2026-12-15T09:00:00'),
        currentEnd: colomboUtc('2026-12-15T18:00:00'),
        version: 1,
      },
    });
    await prisma.break.createMany({
      data: [
        {
          sessionId: sOps.id,
          start: colomboUtc('2026-12-15T11:00:00'),
          end: colomboUtc('2026-12-15T11:15:00'),
        },
        {
          sessionId: sOps.id,
          start: colomboUtc('2026-12-15T13:00:00'),
          end: colomboUtc('2026-12-15T13:45:00'),
        },
      ],
    });

    emp1Cookie = await loginAs('kasun.emp@chronosync.demo');
    mgrEngCookie = await loginAs('nadia.manager@chronosync.demo');
    mgrOpsCookie = await loginAs('rohan.manager@chronosync.demo');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
  });

  it('REP-01..06, REP-27: Authentication, employee/manager scoping, and out-of-scope rejections', async () => {
    // REP-27: Unauthenticated 401
    await request(app.getHttpServer()).get('/attendance/team').expect(401);
    await request(app.getHttpServer()).get('/attendance/export').expect(401);

    // REP-02: Employee cannot access /attendance/team
    await request(app.getHttpServer())
      .get('/attendance/team')
      .set('Cookie', emp1Cookie)
      .expect(403);

    // REP-01: Employee export includes only own records; cannot pass another employeeId
    await request(app.getHttpServer())
      .get(`/attendance/export?employeeId=${emp2Id}`)
      .set('Cookie', emp1Cookie)
      .expect(403);

    const empExport = await request(app.getHttpServer())
      .get('/attendance/export')
      .set('Cookie', emp1Cookie)
      .expect(200);
    const empCsv = parseRfc4180Csv(empExport.text);
    expect(empCsv).toHaveLength(3); // header + 2 emp1 rows

    // REP-03, REP-04, REP-05, REP-06: Manager sees only Engineering, rejects out-of-scope employeeId
    const mgrReport = await request(app.getHttpServer())
      .get('/attendance/team')
      .set('Cookie', mgrEngCookie)
      .expect(200);
    expect(mgrReport.body.total).toBe(4);
    expect(JSON.stringify(mgrReport.body)).not.toContain(empOpsId);

    const filteredEmp1 = await request(app.getHttpServer())
      .get(`/attendance/team?employeeId=${emp1Id}`)
      .set('Cookie', mgrEngCookie)
      .expect(200);
    expect(filteredEmp1.body.total).toBe(2);

    await request(app.getHttpServer())
      .get(`/attendance/team?employeeId=${empOpsId}`)
      .set('Cookie', mgrEngCookie)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/attendance/export?employeeId=${empOpsId}`)
      .set('Cookie', mgrEngCookie)
      .expect(403);

    // Ops manager export has only Ops row (1 row) with RFC 4180 escaping
    const opsExport = await request(app.getHttpServer())
      .get('/attendance/export')
      .set('Cookie', mgrOpsCookie)
      .expect(200);
    const opsCsv = parseRfc4180Csv(opsExport.text);
    expect(opsCsv).toHaveLength(2);
    expect(opsCsv[1][2]).toBe('Tharindu, "Ops"\nUser');
    expect(opsCsv[1][11]).toBe('480'); // REP-09 multi-break
  });

  it('REP-07..13, REP-19, REP-20: Minutes (450/240/0/null), daily totals, and full-dataset summary across pagination', async () => {
    // Request pageSize=1 to verify summary & dailyTotals reflect full dataset (4 records, 690 worked min)
    const page1 = await request(app.getHttpServer())
      .get('/attendance/team?page=1&pageSize=1')
      .set('Cookie', mgrEngCookie)
      .expect(200);

    expect(page1.body.items).toHaveLength(1);
    expect(page1.body.total).toBe(4);
    expect(page1.body.summary.totalRecords).toBe(4);
    expect(page1.body.summary.completedCount).toBe(3);
    expect(page1.body.summary.overdueCount).toBe(1);
    expect(page1.body.summary.incompleteCount).toBe(1);
    expect(page1.body.summary.totalWorkedMinutes).toBe(690); // 450 + 0 + 240
    expect(page1.body.summary.totalBreakMinutes).toBe(30);

    // Check dailyTotals: 2026-12-17 emp2 = null, 2026-12-16 emp1 = 0, 2026-12-15 emp1 = 450, 2026-12-15 emp2 = 240
    const daily = page1.body.dailyTotals;
    expect(daily).toHaveLength(4);
    const dec17 = daily.find((d: { localDate: string }) => d.localDate === '2026-12-17');
    const dec16 = daily.find((d: { localDate: string }) => d.localDate === '2026-12-16');
    expect(dec17.workedMinutes).toBeNull();
    expect(dec16.workedMinutes).toBe(0);

    // When only incomplete sessions match, totalWorkedMinutes is null (not 0)
    const overdueOnly = await request(app.getHttpServer())
      .get('/attendance/team?status=OVERDUE')
      .set('Cookie', mgrEngCookie)
      .expect(200);
    expect(overdueOnly.body.summary.totalRecords).toBe(1);
    expect(overdueOnly.body.summary.totalWorkedMinutes).toBeNull();
  });

  it('REP-10, REP-11, REP-21..26, REP-29, REP-30: Real correction approval updates JSON & CSV 450->480, formula sanitization, and read-only guarantee', async () => {
    // 1. Submit and approve a real correction on normal450SessionId (17:00 -> 17:30 => 450 -> 480)
    const corr = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: normal450SessionId,
        proposedEnd: '2026-12-15T17:30:00+05:30',
        reason: 'Reconcile extra 30 minutes',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/corrections/${corr.body.id}/approve`)
      .set('Cookie', mgrEngCookie)
      .set('Origin', 'http://localhost:3000')
      .send({ reviewNote: 'Approved for report test' })
      .expect(200);

    // REP-29: Second sequential correction (17:30 -> 17:45 => 495m) followed by a rejected correction (REP-11)
    const corr2 = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: normal450SessionId,
        proposedEnd: '2026-12-15T17:45:00+05:30',
        reason: 'Additional 15m',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/corrections/${corr2.body.id}/approve`)
      .set('Cookie', mgrEngCookie)
      .set('Origin', 'http://localhost:3000')
      .send({})
      .expect(200);

    const corrRej = await request(app.getHttpServer())
      .post('/corrections')
      .set('Cookie', emp1Cookie)
      .set('Origin', 'http://localhost:3000')
      .send({
        sessionId: normal450SessionId,
        proposedEnd: '2026-12-15T19:00:00+05:30',
        reason: 'Will be rejected',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/corrections/${corrRej.body.id}/reject`)
      .set('Cookie', mgrEngCookie)
      .set('Origin', 'http://localhost:3000')
      .send({ reviewNote: 'Not approved' })
      .expect(200);

    const auditsBefore = await prisma.auditEvent.count();

    // Fetch JSON report and CSV export with identical filters
    const jsonReport = await request(app.getHttpServer())
      .get('/attendance/team?from=2026-12-15&to=2026-12-17&timezone=Asia/Colombo')
      .set('Cookie', mgrEngCookie)
      .expect(200);

    const csvRes = await request(app.getHttpServer())
      .get('/attendance/export?from=2026-12-15&to=2026-12-17&timezone=Asia/Colombo')
      .set('Cookie', mgrEngCookie)
      .expect(200);

    // REP-26: Headers
    expect(csvRes.headers['content-type']).toContain('text/csv; charset=utf-8');
    expect(csvRes.headers['content-disposition']).toMatch(
      /attachment; filename="chronosync-attendance-team-\d{4}-\d{2}-\d{2}\.csv"/,
    );

    const csvRows = parseRfc4180Csv(csvRes.text);
    expect(csvRows).toHaveLength(jsonReport.body.items.length + 1);

    // REP-21, REP-22, REP-24, REP-25: Exact row & total parity
    let csvWorkedSum = 0;
    for (let i = 0; i < jsonReport.body.items.length; i++) {
      const jsonItem = jsonReport.body.items[i];
      const csvRow = csvRows[i + 1];
      expect(csvRow[0]).toBe(jsonItem.id);
      expect(csvRow[10]).toBe(String(jsonItem.breakMinutes));
      expect(csvRow[11]).toBe(
        jsonItem.workedMinutes === null ? '' : String(jsonItem.workedMinutes),
      );
      expect(csvRow[12]).toBe(jsonItem.status);
      expect(csvRow[14]).toBe(jsonItem.hasApprovedCorrection ? 'YES' : 'NO');
      if (jsonItem.workedMinutes !== null) {
        csvWorkedSum += Number(csvRow[11]);
      }
    }
    expect(csvWorkedSum).toBe(jsonReport.body.summary.totalWorkedMinutes);
    expect(csvWorkedSum).toBe(495 + 0 + 240); // Rejected correction did not alter total

    // Verify hasApprovedCorrection is still true even though latest correctionStatus is REJECTED
    const correctedRow = jsonReport.body.items.find(
      (r: { id: string }) => r.id === normal450SessionId,
    );
    expect(correctedRow.correctionStatus).toBe(CorrectionStatus.REJECTED);
    expect(correctedRow.hasApprovedCorrection).toBe(true);
    expect(correctedRow.originalEnd).toBe(colomboUtc('2026-12-15T17:00:00').toISOString());

    // REP-24: Formula injection sanitized on emp2 name
    const emp2CsvRow = csvRows.find((r) => r[1] === emp2Id);
    expect(emp2CsvRow?.[2].startsWith("'=HYPERLINK")).toBe(true);

    // REP-30: Reports/exports do not mutate DB
    const auditsAfter = await prisma.auditEvent.count();
    expect(auditsAfter).toBe(auditsBefore);
  });

  it('REP-14..18, REP-28: Date/DST boundaries, correction filters, invalid params, and export limit error', async () => {
    // REP-15: DST boundary in America/New_York (2026-11-01 fall-back 25-hour day)
    await prisma.attendanceSession.create({
      data: {
        employeeId: emp1Id,
        originalStart: new Date('2026-11-01T04:00:00.000Z'), // 00:00 EDT
        originalEnd: new Date('2026-11-01T07:00:00.000Z'), // 02:00 EST (3 real hours = 180m)
        currentStart: new Date('2026-11-01T04:00:00.000Z'),
        currentEnd: new Date('2026-11-01T07:00:00.000Z'),
      },
    });
    const dstRep = await request(app.getHttpServer())
      .get('/attendance/team?from=2026-11-01&to=2026-11-01&timezone=America/New_York')
      .set('Cookie', mgrEngCookie)
      .expect(200);
    expect(dstRep.body.total).toBe(1);
    expect(dstRep.body.items[0].workedMinutes).toBe(180);

    // REP-18: Correction status filter NONE
    const noneRep = await request(app.getHttpServer())
      .get('/attendance/team?correctionStatus=NONE')
      .set('Cookie', mgrEngCookie)
      .expect(200);
    expect(noneRep.body.total).toBe(5);

    // REP-16: Invalid ranges, timezone, status, pagination
    await request(app.getHttpServer())
      .get('/attendance/team?from=2026-12-20&to=2026-12-10')
      .set('Cookie', mgrEngCookie)
      .expect(400);
    await request(app.getHttpServer())
      .get('/attendance/team?from=2026-01-01&to=2026-12-31') // > 93 days
      .set('Cookie', mgrEngCookie)
      .expect(400);
    await request(app.getHttpServer())
      .get('/attendance/team?timezone=Bad/Zone')
      .set('Cookie', mgrEngCookie)
      .expect(400);
    await request(app.getHttpServer())
      .get('/attendance/team?status=UNKNOWN')
      .set('Cookie', mgrEngCookie)
      .expect(400);
    await request(app.getHttpServer())
      .get('/attendance/team?pageSize=101')
      .set('Cookie', mgrEngCookie)
      .expect(400);

    // REP-28: Export limit exceeded (EXPORT_MAX_ROWS=20 in test config)
    const base = DateTime.fromISO('2026-10-01T09:00:00', { zone: 'Asia/Colombo' });
    for (let d = 0; d < 21; d++) {
      const s = base.plus({ days: d }).toUTC().toJSDate();
      const e = base.plus({ days: d, hours: 1 }).toUTC().toJSDate();
      await prisma.attendanceSession.create({
        data: {
          employeeId: emp1Id,
          originalStart: s,
          originalEnd: e,
          currentStart: s,
          currentEnd: e,
        },
      });
    }
    const limitRes = await request(app.getHttpServer())
      .get('/attendance/export?from=2026-10-01&to=2026-10-31')
      .set('Cookie', mgrEngCookie)
      .expect(400);
    expect(limitRes.body.code).toBe('REPORT_EXPORT_LIMIT_EXCEEDED');
    expect(mgrEngId).toBeDefined();
    expect(engTeamId).toBeDefined();
    expect(opsTeamId).toBeDefined();
  });

  it('Stage 06 Review: Employee multi-page history matches employee CSV export 100% and same-day sessions aggregate cleanly', async () => {
    // Add a second session on 2026-12-15 for emp1 (19:00-20:00 = 60m)
    await prisma.attendanceSession.create({
      data: {
        employeeId: emp1Id,
        originalStart: colomboUtc('2026-12-15T19:00:00'),
        originalEnd: colomboUtc('2026-12-15T20:00:00'),
        currentStart: colomboUtc('2026-12-15T19:00:00'),
        currentEnd: colomboUtc('2026-12-15T20:00:00'),
        version: 1,
      },
    });

    // Fetch all pages of /attendance/history with pageSize=1
    const allHistoryItems: Array<{
      id: string;
      localDate: string;
      breakMinutes: number;
      workedMinutes: number | null;
      status: string;
      correctionStatus: string | null;
    }> = [];
    for (let page = 1; page <= 3; page++) {
      const pageRes = await request(app.getHttpServer())
        .get(
          `/attendance/history?from=2026-12-15&to=2026-12-16&timezone=Asia/Colombo&page=${page}&pageSize=1`,
        )
        .set('Cookie', emp1Cookie)
        .expect(200);
      expect(pageRes.body.total).toBe(3);
      allHistoryItems.push(...pageRes.body.items);
    }

    const csvRes = await request(app.getHttpServer())
      .get('/attendance/export?from=2026-12-15&to=2026-12-16&timezone=Asia/Colombo')
      .set('Cookie', emp1Cookie)
      .expect(200);
    const csvRows = parseRfc4180Csv(csvRes.text);
    expect(csvRows).toHaveLength(4); // header + 3 emp1 rows

    for (let i = 0; i < allHistoryItems.length; i++) {
      const h = allHistoryItems[i];
      const c = csvRows[i + 1];
      expect(c[0]).toBe(h.id);
      expect(c[4]).toBe(h.localDate);
      expect(c[10]).toBe(String(h.breakMinutes));
      expect(c[11]).toBe(h.workedMinutes === null ? '' : String(h.workedMinutes));
      expect(c[12]).toBe(h.status);
      expect(c[13]).toBe(h.correctionStatus ?? 'NONE');
    }

    // Verify dailyTotals aggregates both 2026-12-15 sessions for emp1 (450 + 60 = 510)
    const teamRep = await request(app.getHttpServer())
      .get(
        `/attendance/team?from=2026-12-15&to=2026-12-16&timezone=Asia/Colombo&employeeId=${emp1Id}`,
      )
      .set('Cookie', mgrEngCookie)
      .expect(200);
    const dec15Daily = teamRep.body.dailyTotals.find(
      (d: { localDate: string }) => d.localDate === '2026-12-15',
    );
    expect(dec15Daily.sessionCount).toBe(2);
    expect(dec15Daily.completedCount).toBe(2);
    expect(dec15Daily.workedMinutes).toBe(510);
  });

  it('Stage 08 Review: GET /attendance/team returns complete teamMembers scoped to manager team without sensitive fields', async () => {
    const res = await request(app.getHttpServer())
      .get(`/attendance/team?page=1&pageSize=1&employeeId=${emp1Id}`)
      .set('Cookie', mgrEngCookie)
      .expect(200);

    expect(res.body.items).toHaveLength(1);
    expect(Array.isArray(res.body.teamMembers)).toBe(true);
    const memberIds = res.body.teamMembers.map((m: { id: string }) => m.id);
    // Engineering manager sees Engineering employees (emp1, emp2) and never Operations employee (empOps)
    expect(memberIds).toContain(emp1Id);
    expect(memberIds).toContain(emp2Id);
    expect(memberIds).not.toContain(empOpsId);

    for (const member of res.body.teamMembers as Array<Record<string, unknown>>) {
      expect(Object.keys(member).sort()).toEqual(['id', 'name']);
      expect(member.passwordHash).toBeUndefined();
      expect(member.email).toBeUndefined();
    }

    // Employee role cannot access /attendance/team
    await request(app.getHttpServer())
      .get('/attendance/team')
      .set('Cookie', emp1Cookie)
      .expect(403);
  });
});
