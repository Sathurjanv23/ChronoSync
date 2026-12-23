import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { runSeed } from './seed';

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

function assertSafeResetTarget(dbUrl: string): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing database reset when NODE_ENV=production.');
  }

  let parsed: URL;
  try {
    parsed = new URL(dbUrl);
  } catch {
    throw new Error('Invalid DATABASE_URL; refusing reset.');
  }

  const allowedHosts = new Set(['localhost', '127.0.0.1', 'postgres']);
  if (!allowedHosts.has(parsed.hostname)) {
    throw new Error(
      `Refusing database reset on non-local host "${parsed.hostname}". Only localhost, 127.0.0.1, or postgres are permitted.`,
    );
  }

  const dbName = parsed.pathname.replace(/^\//, '');
  const isSafeDbName =
    dbName === 'chronosync' ||
    dbName === 'chronosync_test' ||
    dbName.endsWith('_test') ||
    dbName.endsWith('_demo');

  if (!isSafeDbName) {
    throw new Error(
      `Refusing database reset on database "${dbName}". Only local demo/test databases are permitted.`,
    );
  }
}

async function main(): Promise<void> {
  ensureDatabaseUrl();
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('DATABASE_URL is required for db:reset.');
  }

  assertSafeResetTarget(dbUrl);

  const prisma = new PrismaClient();
  try {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "AuditEvent", "CorrectionRequest", "Break", "AttendanceSession", "Employee", "Team" RESTART IDENTITY CASCADE',
    );
    await runSeed(prisma);
    console.log('Database reset and re-seed completed safely.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Reset failed:', err);
  process.exit(1);
});
