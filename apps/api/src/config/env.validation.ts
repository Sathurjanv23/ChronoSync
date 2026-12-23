export interface ValidatedEnv {
  NODE_ENV: string;
  API_PORT: number;
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  COOKIE_NAME: string;
  COOKIE_SECURE: boolean;
  COOKIE_SAMESITE: 'lax' | 'strict' | 'none';
  CORS_ORIGINS: string[];
  LOGIN_RATE_LIMIT_TTL_MS: number;
  LOGIN_RATE_LIMIT_MAX: number;
  SWAGGER_ENABLED: boolean;
}

const PLACEHOLDER_JWT_SECRET = 'replace-with-a-long-random-secret-in-local-env';
const PLACEHOLDER_JWT_SECRET_V2 = 'replace-with-a-long-random-secret-at-least-32-characters';

export function validateEnv(config: Record<string, unknown>): Record<string, unknown> {
  const nodeEnv =
    typeof config.NODE_ENV === 'string' && config.NODE_ENV.trim()
      ? config.NODE_ENV.trim()
      : 'development';

  const databaseUrl = typeof config.DATABASE_URL === 'string' ? config.DATABASE_URL.trim() : '';
  if (!databaseUrl) {
    throw new Error('Environment validation error: DATABASE_URL is required.');
  }

  const jwtSecret = typeof config.JWT_SECRET === 'string' ? config.JWT_SECRET.trim() : '';
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error(
      'Environment validation error: JWT_SECRET is required and must be at least 32 characters.',
    );
  }

  if (
    nodeEnv === 'production' &&
    (jwtSecret === PLACEHOLDER_JWT_SECRET || jwtSecret === PLACEHOLDER_JWT_SECRET_V2)
  ) {
    throw new Error(
      'Environment validation error: JWT_SECRET cannot use a placeholder value in production.',
    );
  }

  const cookieSameSiteRaw =
    typeof config.COOKIE_SAMESITE === 'string'
      ? config.COOKIE_SAMESITE.trim().toLowerCase()
      : 'lax';
  if (
    cookieSameSiteRaw !== 'lax' &&
    cookieSameSiteRaw !== 'strict' &&
    cookieSameSiteRaw !== 'none'
  ) {
    throw new Error(
      'Environment validation error: COOKIE_SAMESITE must be one of lax, strict, or none.',
    );
  }

  const cookieSecureRaw =
    typeof config.COOKIE_SECURE === 'string'
      ? config.COOKIE_SECURE.trim().toLowerCase()
      : undefined;
  const cookieSecure =
    cookieSecureRaw !== undefined ? cookieSecureRaw === 'true' : nodeEnv === 'production';

  if (cookieSameSiteRaw === 'none' && !cookieSecure) {
    throw new Error(
      'Environment validation error: COOKIE_SAMESITE=none requires COOKIE_SECURE=true.',
    );
  }

  const corsOriginRaw =
    typeof config.CORS_ORIGIN === 'string' && config.CORS_ORIGIN.trim()
      ? config.CORS_ORIGIN.trim()
      : 'http://localhost:3000';
  const corsOrigins = corsOriginRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  if (corsOrigins.includes('*')) {
    throw new Error(
      'Environment validation error: CORS_ORIGIN must not contain wildcard "*" when credentials are enabled.',
    );
  }

  const ttlMs = Number(config.LOGIN_RATE_LIMIT_TTL_MS ?? 60000);
  const limitMax = Number(config.LOGIN_RATE_LIMIT_MAX ?? 10);
  if (!Number.isFinite(ttlMs) || ttlMs <= 0 || !Number.isFinite(limitMax) || limitMax <= 0) {
    throw new Error(
      'Environment validation error: LOGIN_RATE_LIMIT_TTL_MS and LOGIN_RATE_LIMIT_MAX must be positive numbers.',
    );
  }

  return {
    ...config,
    NODE_ENV: nodeEnv,
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN:
      typeof config.JWT_EXPIRES_IN === 'string' && config.JWT_EXPIRES_IN.trim()
        ? config.JWT_EXPIRES_IN.trim()
        : '8h',
    JWT_ISSUER:
      typeof config.JWT_ISSUER === 'string' && config.JWT_ISSUER.trim()
        ? config.JWT_ISSUER.trim()
        : 'chronosync-api',
    JWT_AUDIENCE:
      typeof config.JWT_AUDIENCE === 'string' && config.JWT_AUDIENCE.trim()
        ? config.JWT_AUDIENCE.trim()
        : 'chronosync-web',
    COOKIE_NAME:
      typeof config.COOKIE_NAME === 'string' && config.COOKIE_NAME.trim()
        ? config.COOKIE_NAME.trim()
        : 'chronosync_token',
    COOKIE_SAMESITE: cookieSameSiteRaw,
    CORS_ORIGIN: corsOrigins.join(','),
  };
}

export function parseDurationToMs(duration: string): number {
  const match = /^(\d+)(ms|s|m|h|d)$/.exec(duration.trim());
  if (!match) {
    throw new Error(`Invalid duration format "${duration}". Expected e.g. 8h, 30m, 3600s.`);
  }
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = {
    ms: 1,
    s: 1000,
    m: 60_000,
    h: 3_600_000,
    d: 86_400_000,
  };
  return value * multipliers[unit];
}
