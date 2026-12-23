import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { Roles } from '../src/auth/decorators/roles.decorator';

@Controller('test-authz')
class TestAuthzController {
  @Roles(Role.MANAGER)
  @Get('manager-only')
  managerOnly(): { ok: boolean } {
    return { ok: true };
  }
}

const TEST_JWT_SECRET = 'test-only-super-secret-jwt-signing-key-32-chars-min';
const TEST_DEMO_PASS = 'DemoPass123!';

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

function applyTestEnv(overrides: Record<string, string> = {}): void {
  const testDbUrl = resolveTestDatabaseUrl();
  const parsed = new URL(testDbUrl);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run auth integration tests against non-test DB "${dbName}"`);
  }

  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = testDbUrl;
  process.env.JWT_SECRET = TEST_JWT_SECRET;
  process.env.JWT_EXPIRES_IN = '8h';
  process.env.JWT_ISSUER = 'chronosync-api';
  process.env.JWT_AUDIENCE = 'chronosync-web';
  process.env.COOKIE_NAME = 'chronosync_token';
  process.env.COOKIE_SECURE = 'false';
  process.env.COOKIE_SAMESITE = 'lax';
  process.env.CORS_ORIGIN = 'http://localhost:3000';
  process.env.LOGIN_RATE_LIMIT_TTL_MS = '60000';
  process.env.LOGIN_RATE_LIMIT_MAX = '10';
  process.env.SWAGGER_ENABLED = 'false';

  for (const [k, v] of Object.entries(overrides)) {
    process.env[k] = v;
  }
}

describe('Authentication & Request Security (AUTH-01 .. AUTH-19)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let jwtService: JwtService;
  let engTeamId: string;
  let opsTeamId: string;
  let empId: string;
  let mgrId: string;

  beforeAll(async () => {
    applyTestEnv();
    prisma = new PrismaClient({
      datasources: { db: { url: process.env.DATABASE_URL } },
    });
    await prisma.$connect();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestAuthzController],
    })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          ...process.env,
          LOGIN_RATE_LIMIT_MAX: '50',
          LOGIN_RATE_LIMIT_TTL_MS: '60000',
        }),
      )
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    jwtService = app.get(JwtService);
  });

  beforeEach(async () => {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "AuditEvent", "CorrectionRequest", "Break", "AttendanceSession", "Employee", "Team" RESTART IDENTITY CASCADE',
    );

    const eng = await prisma.team.create({ data: { name: 'Engineering' } });
    const ops = await prisma.team.create({ data: { name: 'Operations' } });
    engTeamId = eng.id;
    opsTeamId = ops.id;

    const hash = await bcrypt.hash(TEST_DEMO_PASS, 10);
    const emp = await prisma.employee.create({
      data: {
        teamId: engTeamId,
        name: 'Kasun Silva',
        email: 'kasun.emp@chronosync.demo',
        passwordHash: hash,
        role: Role.EMPLOYEE,
      },
    });
    empId = emp.id;

    const mgr = await prisma.employee.create({
      data: {
        teamId: engTeamId,
        name: 'Nadia Perera',
        email: 'nadia.manager@chronosync.demo',
        passwordHash: hash,
        role: Role.MANAGER,
      },
    });
    mgrId = mgr.id;
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  it('AUTH-01 & AUTH-18: Valid employee login succeeds, sets HttpOnly cookie, and omits passwordHash/token/secret', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: '  Kasun.Emp@ChronoSync.Demo ', password: TEST_DEMO_PASS })
      .expect(200);

    expect(res.body.user).toEqual({
      id: empId,
      email: 'kasun.emp@chronosync.demo',
      name: 'Kasun Silva',
      role: Role.EMPLOYEE,
      teamId: engTeamId,
      teamName: 'Engineering',
    });

    const rawBody = JSON.stringify(res.body);
    expect(rawBody).not.toContain('passwordHash');
    expect(rawBody).not.toContain('accessToken');
    expect(rawBody).not.toContain(TEST_JWT_SECRET);

    const setCookie = res.headers['set-cookie']?.[0];
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain('chronosync_token=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
  });

  it('AUTH-02: Valid manager login succeeds', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'nadia.manager@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(200);

    expect(res.body.user.id).toBe(mgrId);
    expect(res.body.user.role).toBe(Role.MANAGER);
  });

  it('AUTH-03 & AUTH-04: Wrong password and unknown email return identical generic 401', async () => {
    const wrongPassRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'kasun.emp@chronosync.demo', password: 'WrongPassword!' })
      .expect(401);

    const unknownEmailRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'nobody@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(401);

    expect(wrongPassRes.body.message).toBe('Invalid email or password');
    expect(unknownEmailRes.body.message).toBe('Invalid email or password');
    expect(wrongPassRes.headers['set-cookie']).toBeUndefined();
    expect(unknownEmailRes.headers['set-cookie']).toBeUndefined();
  });

  it('AUTH-05 & AUTH-06: Malformed payload and unexpected privilege fields are rejected with 400', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'not-an-email', password: '' })
      .expect(400);

    const privRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'kasun.emp@chronosync.demo',
        password: TEST_DEMO_PASS,
        role: 'MANAGER',
        teamId: opsTeamId,
      })
      .expect(400);

    expect(JSON.stringify(privRes.body)).toContain('should not exist');
  });

  it('AUTH-07 & AUTH-08: Unauthenticated GET /auth/me returns 401; authenticated returns profile', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'kasun.emp@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(200);

    const cookie = loginRes.headers['set-cookie'][0];

    const meRes = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200);

    expect(meRes.body.user.id).toBe(empId);
    expect(meRes.body.user.email).toBe('kasun.emp@chronosync.demo');
    expect(JSON.stringify(meRes.body)).not.toContain('passwordHash');
  });

  it('AUTH-09 & AUTH-10: Invalid, wrong-issuer, and expired JWTs return 401', async () => {
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', 'chronosync_token=malformed.jwt.value')
      .expect(401);

    const wrongSecretToken = await jwtService.signAsync(
      { sub: empId },
      {
        secret: 'wrong-secret-key-that-must-fail-verification-1234',
        algorithm: 'HS256',
        expiresIn: 3600,
        issuer: 'chronosync-api',
        audience: 'chronosync-web',
      },
    );
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', `chronosync_token=${wrongSecretToken}`)
      .expect(401);

    const expiredToken = await jwtService.signAsync(
      { sub: empId },
      {
        secret: TEST_JWT_SECRET,
        algorithm: 'HS256',
        expiresIn: -10,
        issuer: 'chronosync-api',
        audience: 'chronosync-web',
      },
    );
    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', `chronosync_token=${expiredToken}`)
      .expect(401);
  });

  it('AUTH-11: Logout clears authentication cookie with matching attributes', async () => {
    const res = await request(app.getHttpServer()).post('/auth/logout').expect(200);
    expect(res.body).toEqual({ message: 'Logged out' });

    const setCookie = res.headers['set-cookie']?.[0];
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain('chronosync_token=;');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');
  });

  it('AUTH-12 (HTTP): AuthGuard + RolesGuard enforce 401 unauthenticated, 403 for EMPLOYEE, and 200 for MANAGER', async () => {
    await request(app.getHttpServer()).get('/test-authz/manager-only').expect(401);

    const empLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'kasun.emp@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(200);
    await request(app.getHttpServer())
      .get('/test-authz/manager-only')
      .set('Cookie', empLogin.headers['set-cookie'][0])
      .expect(403);

    const mgrLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'nadia.manager@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(200);
    await request(app.getHttpServer())
      .get('/test-authz/manager-only')
      .set('Cookie', mgrLogin.headers['set-cookie'][0])
      .expect(200);
  });

  it('AUTH-16: Origin/CSRF policy handles trusted/untrusted Origin, Origin: null, Referer, missing headers with cookie, and Sec-Fetch-Site', async () => {
    const beforeCount = await prisma.employee.count();

    // Trusted Origin succeeds
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({ email: 'kasun.emp@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(200);
    const cookie = loginRes.headers['set-cookie'][0];

    // Untrusted Origin rejected
    await request(app.getHttpServer())
      .post('/auth/login')
      .set('Origin', 'https://evil.example.com')
      .send({ email: 'kasun.emp@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(403);

    // Origin: null rejected
    await request(app.getHttpServer())
      .post('/auth/login')
      .set('Origin', 'null')
      .send({ email: 'kasun.emp@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(403);

    // Missing Origin + untrusted Referer rejected
    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', cookie)
      .set('Referer', 'https://evil.example.com/page')
      .expect(403);

    // Missing Origin + trusted Referer allowed
    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', cookie)
      .set('Referer', 'http://localhost:3000/dashboard')
      .expect(200);

    // Missing both Origin and Referer with cookie (and no Sec-Fetch-Site: same-origin) rejected
    await request(app.getHttpServer()).post('/auth/logout').set('Cookie', cookie).expect(403);

    // Sec-Fetch-Site: cross-site rejected even with trusted Origin
    await request(app.getHttpServer())
      .post('/auth/logout')
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .set('Sec-Fetch-Site', 'cross-site')
      .expect(403);

    const afterCount = await prisma.employee.count();
    expect(afterCount).toBe(beforeCount);
  });

  it('AUTH-19: Role and team changes in PostgreSQL are immediately respected on GET /auth/me', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'kasun.emp@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(200);

    const cookie = loginRes.headers['set-cookie'][0];

    await prisma.employee.update({
      where: { id: empId },
      data: { role: Role.MANAGER, teamId: opsTeamId },
    });

    const meRes = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Cookie', cookie)
      .expect(200);

    expect(meRes.body.user.role).toBe(Role.MANAGER);
    expect(meRes.body.user.teamId).toBe(opsTeamId);
    expect(meRes.body.user.teamName).toBe('Operations');
  });
});

describe('Rate Limiting & Secure Cookie Attributes (AUTH-15, AUTH-17)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    applyTestEnv({
      COOKIE_SECURE: 'true',
      COOKIE_SAMESITE: 'strict',
      LOGIN_RATE_LIMIT_MAX: '2',
      LOGIN_RATE_LIMIT_TTL_MS: '60000',
    });

    prisma = new PrismaClient({
      datasources: { db: { url: process.env.DATABASE_URL } },
    });
    await prisma.$connect();

    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "AuditEvent", "CorrectionRequest", "Break", "AttendanceSession", "Employee", "Team" RESTART IDENTITY CASCADE',
    );
    const eng = await prisma.team.create({ data: { name: 'Engineering' } });
    const hash = await bcrypt.hash(TEST_DEMO_PASS, 10);
    await prisma.employee.create({
      data: {
        teamId: eng.id,
        name: 'Kasun Silva',
        email: 'kasun.emp@chronosync.demo',
        passwordHash: hash,
        role: Role.EMPLOYEE,
      },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          ...process.env,
          COOKIE_SECURE: 'true',
          COOKIE_SAMESITE: 'strict',
          LOGIN_RATE_LIMIT_MAX: '2',
          LOGIN_RATE_LIMIT_TTL_MS: '800',
        }),
      )
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (prisma) {
      await prisma.$disconnect();
    }
    applyTestEnv();
  });

  it('AUTH-17 & AUTH-15: Cookie attributes reflect COOKIE_SECURE=true/SameSite=Strict, rate limiting ignores X-Forwarded-For spoofing, returns 429 + Retry-After, and resets after TTL', async () => {
    const first = await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', '203.0.113.1')
      .send({ email: 'kasun.emp@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(200);

    const setCookie = first.headers['set-cookie']?.[0];
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');

    await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', '203.0.113.2')
      .send({ email: 'kasun.emp@chronosync.demo', password: 'wrong' })
      .expect(401);

    const limited = await request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', '203.0.113.3')
      .send({ email: 'kasun.emp@chronosync.demo', password: 'wrong' })
      .expect(429);
    expect(limited.headers['retry-after']).toBeDefined();

    // After TTL window expires, requests are permitted again
    await new Promise((r) => setTimeout(r, 900));
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'kasun.emp@chronosync.demo', password: TEST_DEMO_PASS })
      .expect(200);
  });
});
