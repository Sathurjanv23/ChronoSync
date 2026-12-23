import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

export default async function globalSetup(): Promise<void> {
  const apiDir = resolve(process.cwd(), '../api');
  const testDbUrl =
    process.env.TEST_DATABASE_URL ||
    'postgresql://chronosync:chronosync@localhost:5432/chronosync_test?schema=public';

  execSync('npx prisma migrate deploy', {
    cwd: apiDir,
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: testDbUrl },
  });

  execSync('npx tsx prisma/seed-e2e.ts', {
    cwd: apiDir,
    stdio: 'inherit',
    env: { ...process.env, TEST_DATABASE_URL: testDbUrl },
  });
}
