import { defineConfig, devices } from '@playwright/test';

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  'postgresql://chronosync:chronosync@localhost:5432/chronosync_test?schema=public';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'node ../api/dist/src/main.js',
      url: 'http://localhost:4000/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        API_PORT: '4000',
        DATABASE_URL: TEST_DB_URL,
        JWT_SECRET: 'playwright-test-jwt-secret-at-least-32-chars',
        JWT_EXPIRES_IN: '8h',
        JWT_ISSUER: 'chronosync-api',
        JWT_AUDIENCE: 'chronosync-web',
        COOKIE_NAME: 'chronosync_token',
        COOKIE_SECURE: 'false',
        COOKIE_SAMESITE: 'lax',
        CORS_ORIGIN: 'http://localhost:3000',
        LOGIN_RATE_LIMIT_TTL_MS: '60000',
        LOGIN_RATE_LIMIT_MAX: '100',
        SWAGGER_ENABLED: 'false',
        DEFAULT_TIMEZONE: 'Asia/Colombo',
        MISSING_CLOCKOUT_HOURS: '16',
        EXPORT_MAX_ROWS: '5000',
      },
    },
    {
      command: 'npm run start',
      url: 'http://localhost:3000/login',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        ...process.env,
        NEXT_PUBLIC_API_URL: 'http://localhost:4000',
      },
    },
  ],
});
