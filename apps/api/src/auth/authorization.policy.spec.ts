import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { validateEnv } from '../config/env.validation';
import type { AuthenticatedUser } from './auth.types';
import {
  assertCanReviewCorrection,
  assertManagerTeamScope,
  assertSelfAccess,
  assertTeamReadAccess,
} from './authorization.policy';
import { RolesGuard } from './guards/roles.guard';

describe('Authorization Policy & RolesGuard (AUTH-12, AUTH-13, AUTH-14)', () => {
  const empEng: AuthenticatedUser = {
    id: 'emp-eng-1',
    email: 'kasun.emp@chronosync.demo',
    name: 'Kasun Silva',
    role: Role.EMPLOYEE,
    teamId: 'team-eng',
    teamName: 'Engineering',
  };

  const mgrEng: AuthenticatedUser = {
    id: 'mgr-eng-1',
    email: 'nadia.manager@chronosync.demo',
    name: 'Nadia Perera',
    role: Role.MANAGER,
    teamId: 'team-eng',
    teamName: 'Engineering',
  };

  const empOps: AuthenticatedUser = {
    id: 'emp-ops-1',
    email: 'tharindu.emp@chronosync.demo',
    name: 'Tharindu Bandara',
    role: Role.EMPLOYEE,
    teamId: 'team-ops',
    teamName: 'Operations',
  };

  it('AUTH-12: RolesGuard forbids EMPLOYEE from manager-only endpoints', () => {
    const reflector = {
      getAllAndOverride: () => [Role.MANAGER],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    const empContext = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: empEng }),
      }),
    } as unknown as ExecutionContext;

    expect(() => guard.canActivate(empContext)).toThrow(ForbiddenException);

    const mgrContext = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: mgrEng }),
      }),
    } as unknown as ExecutionContext;

    expect(guard.canActivate(mgrContext)).toBe(true);
  });

  it('AUTH-13: Manager authorization forbids cross-team access and self-approval', () => {
    expect(() => assertTeamReadAccess(mgrEng, { id: empEng.id, teamId: 'team-eng' })).not.toThrow();
    expect(() => assertTeamReadAccess(mgrEng, { id: empOps.id, teamId: 'team-ops' })).toThrow(
      ForbiddenException,
    );

    expect(() => assertManagerTeamScope(mgrEng, 'team-eng')).not.toThrow();
    expect(() => assertManagerTeamScope(mgrEng, 'team-ops')).toThrow(ForbiddenException);
    expect(() => assertManagerTeamScope(empEng, 'team-eng')).toThrow(ForbiddenException);

    expect(() =>
      assertCanReviewCorrection(mgrEng, { id: empEng.id, teamId: 'team-eng' }),
    ).not.toThrow();
    expect(() => assertCanReviewCorrection(mgrEng, { id: mgrEng.id, teamId: 'team-eng' })).toThrow(
      ForbiddenException,
    );
    expect(() => assertCanReviewCorrection(mgrEng, { id: empOps.id, teamId: 'team-ops' })).toThrow(
      ForbiddenException,
    );
  });

  it('AUTH-14: Employee authorization forbids accessing another employee record', () => {
    expect(() => assertSelfAccess(empEng, empEng.id)).not.toThrow();
    expect(() => assertSelfAccess(empEng, 'emp-eng-2')).toThrow(ForbiddenException);

    expect(() => assertTeamReadAccess(empEng, { id: empEng.id, teamId: 'team-eng' })).not.toThrow();
    expect(() => assertTeamReadAccess(empEng, { id: 'emp-eng-2', teamId: 'team-eng' })).toThrow(
      ForbiddenException,
    );
  });

  it('validateEnv rejects missing, short, or production-placeholder JWT_SECRET and wildcard CORS', () => {
    expect(() =>
      validateEnv({ DATABASE_URL: 'postgresql://localhost/test', JWT_SECRET: 'short' }),
    ).toThrow();

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://localhost/test',
        JWT_SECRET: 'replace-with-a-long-random-secret-at-least-32-characters',
      }),
    ).toThrow();

    expect(() =>
      validateEnv({
        DATABASE_URL: 'postgresql://localhost/test',
        JWT_SECRET: 'a-very-long-random-secret-key-for-testing-only-1234',
        CORS_ORIGIN: '*',
      }),
    ).toThrow();

    expect(() =>
      validateEnv({
        DATABASE_URL: 'postgresql://localhost/test',
        JWT_SECRET: 'a-very-long-random-secret-key-for-testing-only-1234',
        COOKIE_SAMESITE: 'none',
        COOKIE_SECURE: 'false',
      }),
    ).toThrow();
  });
});
