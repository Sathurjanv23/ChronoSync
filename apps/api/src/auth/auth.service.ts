import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import type { CookieOptions } from 'express';
import { parseDurationToMs } from '../config/env.validation';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser, JwtPayload } from './auth.types';
import type { LoginDto } from './dto/login.dto';

// Precomputed valid bcrypt hash used to equalize timing when email is not found
const DUMMY_PASSWORD_HASH = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

@Injectable()
export class AuthService {
  private readonly jwtSecret: string;
  private readonly jwtExpiresInSeconds: number;
  private readonly jwtIssuer: string;
  private readonly jwtAudience: string;
  private readonly cookieName: string;
  private readonly cookieSecure: boolean;
  private readonly cookieSameSite: 'lax' | 'strict' | 'none';
  private readonly cookieMaxAgeMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    this.jwtSecret = this.configService.getOrThrow<string>('JWT_SECRET');
    const expiresInRaw = this.configService.get<string>('JWT_EXPIRES_IN', '8h');
    this.cookieMaxAgeMs = parseDurationToMs(expiresInRaw);
    this.jwtExpiresInSeconds = Math.floor(this.cookieMaxAgeMs / 1000);
    this.jwtIssuer = this.configService.get<string>('JWT_ISSUER', 'chronosync-api');
    this.jwtAudience = this.configService.get<string>('JWT_AUDIENCE', 'chronosync-web');
    this.cookieName = this.configService.get<string>('COOKIE_NAME', 'chronosync_token');

    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const cookieSecureRaw = this.configService.get<string>('COOKIE_SECURE');
    this.cookieSecure =
      cookieSecureRaw !== undefined
        ? cookieSecureRaw.toLowerCase() === 'true'
        : nodeEnv === 'production';

    this.cookieSameSite = this.configService.get<'lax' | 'strict' | 'none'>(
      'COOKIE_SAMESITE',
      'lax',
    );
  }

  getCookieName(): string {
    return this.cookieName;
  }

  getCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
      path: '/',
      maxAge: this.cookieMaxAgeMs,
    };
  }

  getClearCookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
      path: '/',
    };
  }

  async login(dto: LoginDto): Promise<{ accessToken: string; user: AuthenticatedUser }> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const employee = await this.prisma.employee.findUnique({
      where: { email: normalizedEmail },
      include: { team: true },
    });

    const hashToCompare = employee?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const isPasswordValid = await bcrypt.compare(dto.password, hashToCompare);

    if (!employee || !isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const payload: JwtPayload = { sub: employee.id };
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.jwtSecret,
      algorithm: 'HS256',
      expiresIn: this.jwtExpiresInSeconds,
      issuer: this.jwtIssuer,
      audience: this.jwtAudience,
    });

    return {
      accessToken,
      user: {
        id: employee.id,
        email: employee.email,
        name: employee.name,
        role: employee.role,
        teamId: employee.teamId,
        teamName: employee.team.name,
      },
    };
  }

  async verifyTokenAndResolveUser(token: string): Promise<AuthenticatedUser> {
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, {
        secret: this.jwtSecret,
        algorithms: ['HS256'],
        issuer: this.jwtIssuer,
        audience: this.jwtAudience,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired authentication token');
    }

    if (!payload?.sub || typeof payload.sub !== 'string') {
      throw new UnauthorizedException('Invalid authentication token subject');
    }

    // Always resolve current role and team from PostgreSQL rather than trusting token claims
    const employee = await this.prisma.employee.findUnique({
      where: { id: payload.sub },
      include: { team: true },
    });

    if (!employee) {
      throw new UnauthorizedException('Authenticated user no longer exists');
    }

    return {
      id: employee.id,
      email: employee.email,
      name: employee.name,
      role: employee.role,
      teamId: employee.teamId,
      teamName: employee.team.name,
    };
  }
}
