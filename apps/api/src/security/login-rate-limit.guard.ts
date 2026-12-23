import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const MAX_TRACKED_BUCKETS = 10_000;

/**
 * Single-instance in-memory login rate limiter keyed by Express `req.ip`
 * (ignores spoofed X-Forwarded-For unless Express trust proxy is explicitly enabled).
 */
@Injectable()
export class LoginRateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, RateLimitBucket>();
  private readonly ttlMs: number;
  private readonly maxAttempts: number;

  constructor(private readonly configService: ConfigService) {
    this.ttlMs = Number(this.configService.get('LOGIN_RATE_LIMIT_TTL_MS', 60000));
    this.maxAttempts = Number(this.configService.get('LOGIN_RATE_LIMIT_MAX', 10));
  }

  private pruneExpired(now: number): void {
    for (const [k, bucket] of this.buckets.entries()) {
      if (now >= bucket.resetAt) {
        this.buckets.delete(k);
      }
    }
    while (this.buckets.size >= MAX_TRACKED_BUCKETS) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
    }
  }

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    // Use socket-derived req.ip; never trust raw X-Forwarded-For without trusted proxy config
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();

    if (this.buckets.size > 1000) {
      this.pruneExpired(now);
    }

    const existing = this.buckets.get(key);
    if (!existing || now >= existing.resetAt) {
      if (this.buckets.size >= MAX_TRACKED_BUCKETS) {
        this.pruneExpired(now);
      }
      this.buckets.set(key, { count: 1, resetAt: now + this.ttlMs });
      return true;
    }

    existing.count += 1;
    if (existing.count > this.maxAttempts) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          message: 'Too many login attempts. Please try again later.',
          retryAfterSeconds: retryAfterSec,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
