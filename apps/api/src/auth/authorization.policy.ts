import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from './auth.types';

/**
 * Ensures the actor is the owner of an employee-scoped resource.
 */
export function assertSelfAccess(actor: AuthenticatedUser, targetEmployeeId: string): void {
  if (actor.id !== targetEmployeeId) {
    throw new ForbiddenException('You are not authorized to access another employee record');
  }
}

/**
 * Allows an employee to read their own record, or a manager to read records
 * belonging to members of their own team.
 */
export function assertTeamReadAccess(
  actor: AuthenticatedUser,
  targetEmployee: { id: string; teamId: string },
): void {
  if (actor.id === targetEmployee.id) {
    return;
  }
  if (actor.role === Role.MANAGER && actor.teamId === targetEmployee.teamId) {
    return;
  }
  throw new ForbiddenException('Cross-team or unauthorized record access is forbidden');
}

/**
 * Ensures the actor is a manager operating within their own team scope.
 */
export function assertManagerTeamScope(actor: AuthenticatedUser, targetTeamId: string): void {
  if (actor.role !== Role.MANAGER) {
    throw new ForbiddenException('Manager role is required');
  }
  if (actor.teamId !== targetTeamId) {
    throw new ForbiddenException('Managers cannot access resources outside their assigned team');
  }
}

/**
 * Ensures the actor is a manager in the requester's team and is not reviewing
 * their own correction request.
 */
export function assertCanReviewCorrection(
  actor: AuthenticatedUser,
  requester: { id: string; teamId: string },
): void {
  assertManagerTeamScope(actor, requester.teamId);
  if (actor.id === requester.id) {
    throw new ForbiddenException('Managers cannot approve or reject their own correction requests');
  }
}
