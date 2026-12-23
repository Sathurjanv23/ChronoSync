import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AttendanceSession,
  Break,
  CorrectionRequest,
  CorrectionStatus,
  Employee,
  Prisma,
  Role,
  Team,
} from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  assertCanReviewCorrection,
  assertSelfAccess,
  assertTeamReadAccess,
} from '../auth/authorization.policy';
import { ClockService } from '../common/clock/clock.service';
import { acquireEmployeeLock } from '../common/locking/employee-lock';
import {
  assertValidTimezone,
  calculateWorkedMinutes,
  localDateBoundsToUtc,
} from '../common/time/time-calculations';
import { PrismaService } from '../prisma/prisma.service';
import { throwCorrectionBadRequest, throwCorrectionConflict } from './corrections.types';
import { CreateCorrectionDto } from './dto/create-correction.dto';
import {
  AttendanceAuditResponseDto,
  CorrectionItemDto,
  CorrectionListResponseDto,
} from './dto/correction-response.dto';
import { ListCorrectionsQueryDto } from './dto/list-corrections-query.dto';
import { ApproveCorrectionDto, RejectCorrectionDto } from './dto/review-correction.dto';

const TRANSACTION_TIMEOUT_MS = 10_000;

type CorrectionWithRelations = CorrectionRequest & {
  requester: Employee & { team: Team };
  reviewer: Employee | null;
  session: AttendanceSession & { breaks: Break[] };
};

@Injectable()
export class CorrectionsService {
  private readonly defaultTimezone: string;
  private readonly missingClockoutHours: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: ClockService,
    private readonly configService: ConfigService,
  ) {
    this.defaultTimezone = this.configService.get<string>('DEFAULT_TIMEZONE', 'Asia/Colombo');
    this.missingClockoutHours = Number(this.configService.get('MISSING_CLOCKOUT_HOURS', 16));
  }

  private safeMinutes(start: Date, end: Date | null, breaks: Break[]): number | null {
    if (end === null) {
      return null;
    }
    try {
      return calculateWorkedMinutes(start, end, breaks);
    } catch {
      return null;
    }
  }

  private toCorrectionItemDto(item: CorrectionWithRelations): CorrectionItemDto {
    const { session, requester, reviewer } = item;
    const originalMinutes = this.safeMinutes(
      session.originalStart,
      session.originalEnd,
      session.breaks,
    );
    const beforeMinutes = this.safeMinutes(item.beforeStart, item.beforeEnd, session.breaks);
    const proposedMinutes = this.safeMinutes(item.proposedStart, item.proposedEnd, session.breaks);
    const adjustmentMinutes =
      beforeMinutes !== null && proposedMinutes !== null ? proposedMinutes - beforeMinutes : null;

    return {
      id: item.id,
      sessionId: item.sessionId,
      employee: {
        id: requester.id,
        name: requester.name,
        email: requester.email,
        teamId: requester.teamId,
        teamName: requester.team.name,
      },
      originalStart: session.originalStart.toISOString(),
      originalEnd: session.originalEnd ? session.originalEnd.toISOString() : null,
      beforeStart: item.beforeStart.toISOString(),
      beforeEnd: item.beforeEnd ? item.beforeEnd.toISOString() : null,
      proposedStart: item.proposedStart.toISOString(),
      proposedEnd: item.proposedEnd.toISOString(),
      originalMinutes,
      beforeMinutes,
      proposedMinutes: proposedMinutes ?? 0,
      adjustmentMinutes,
      reason: item.reason,
      status: item.status,
      createdAt: item.createdAt.toISOString(),
      baseVersion: item.baseVersion,
      currentVersion: session.version,
      isStale: item.status === CorrectionStatus.PENDING && item.baseVersion !== session.version,
      reviewer: reviewer
        ? {
            id: reviewer.id,
            name: reviewer.name,
            email: reviewer.email,
          }
        : null,
      reviewNote: item.reviewNote ?? null,
      reviewedAt: item.reviewedAt ? item.reviewedAt.toISOString() : null,
    };
  }

  private mapDatabaseError(err: unknown): never {
    if (err instanceof HttpException) {
      throw err;
    }
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') {
        const msg = err.message ?? '';
        if (msg.includes('CorrectionRequest_one_pending_per_session_idx')) {
          throwCorrectionConflict(
            'CORRECTION_ALREADY_PENDING',
            'A pending correction request already exists for this session',
          );
        }
        throwCorrectionConflict(
          'CORRECTION_ATTENDANCE_CONFLICT',
          'Correction conflicts with existing attendance constraints',
        );
      }
      if (err.code === 'P2034') {
        throwCorrectionConflict(
          'CORRECTION_ATTENDANCE_CONFLICT',
          'Concurrent modification conflict; please refresh and retry',
        );
      }
    }

    const message = err instanceof Error ? err.message : '';
    if (message.includes('23P01')) {
      throwCorrectionConflict(
        'CORRECTION_ATTENDANCE_CONFLICT',
        'Proposed interval overlaps another attendance session',
      );
    }
    if (message.includes('23505')) {
      throwCorrectionConflict(
        'CORRECTION_ALREADY_PENDING',
        'A pending correction request already exists for this session',
      );
    }
    if (message.includes('23514')) {
      throwCorrectionBadRequest(
        'INVALID_CORRECTION_INTERVAL',
        'Invalid correction interval or review state',
      );
    }

    throw err;
  }

  private async validateProposedInterval(
    tx: Prisma.TransactionClient,
    employeeId: string,
    sessionId: string,
    proposedStart: Date,
    proposedEnd: Date,
    breaks: Break[],
    now: Date,
  ): Promise<void> {
    if (proposedEnd.getTime() < proposedStart.getTime()) {
      throwCorrectionBadRequest(
        'INVALID_CORRECTION_INTERVAL',
        'Proposed end timestamp cannot precede proposed start timestamp',
      );
    }

    if (proposedStart.getTime() > now.getTime() || proposedEnd.getTime() > now.getTime()) {
      throwCorrectionBadRequest(
        'INVALID_CORRECTION_INTERVAL',
        'Proposed timestamps cannot be in the future',
      );
    }

    if (breaks.some((b) => b.end === null)) {
      throwCorrectionConflict(
        'CORRECTION_BREAK_CONFLICT',
        'An open break must be ended normally before correcting or completing the session',
      );
    }

    for (const brk of breaks) {
      if (
        brk.start.getTime() < proposedStart.getTime() ||
        brk.end!.getTime() > proposedEnd.getTime()
      ) {
        throwCorrectionConflict(
          'CORRECTION_BREAK_CONFLICT',
          'All existing breaks must remain enclosed within the proposed attendance interval',
        );
      }
    }

    if (proposedEnd.getTime() > proposedStart.getTime()) {
      const overlapping = await tx.attendanceSession.findFirst({
        where: {
          employeeId,
          id: { not: sessionId },
          currentStart: { lt: proposedEnd },
          OR: [{ currentEnd: null }, { currentEnd: { gt: proposedStart } }],
        },
      });
      if (overlapping) {
        throwCorrectionConflict(
          'CORRECTION_ATTENDANCE_CONFLICT',
          'Proposed interval overlaps another attendance session',
        );
      }
    }
  }

  async createCorrection(
    actor: AuthenticatedUser,
    dto: CreateCorrectionDto,
  ): Promise<CorrectionItemDto> {
    if (!dto.proposedStart && !dto.proposedEnd) {
      throwCorrectionBadRequest(
        'INVALID_CORRECTION_INTERVAL',
        'At least one of proposedStart or proposedEnd must be provided',
      );
    }

    try {
      const createdId = await this.prisma.$transaction(
        async (tx) => {
          const initialSession = await tx.attendanceSession.findUnique({
            where: { id: dto.sessionId },
            select: { id: true, employeeId: true },
          });
          if (!initialSession) {
            throw new NotFoundException('Attendance session not found');
          }

          assertSelfAccess(actor, initialSession.employeeId);
          await acquireEmployeeLock(tx, initialSession.employeeId);

          const now = this.clockService.now();
          const session = await tx.attendanceSession.findUnique({
            where: { id: dto.sessionId },
            include: { breaks: { orderBy: { start: 'asc' } } },
          });
          if (!session) {
            throw new NotFoundException('Attendance session not found');
          }

          // Active, non-overdue live shifts must be clocked out normally
          if (
            session.currentEnd === null &&
            now.getTime() - session.currentStart.getTime() < this.missingClockoutHours * 3_600_000
          ) {
            throwCorrectionConflict(
              'CORRECTION_ATTENDANCE_CONFLICT',
              `Active live attendance sessions must be clocked out normally; only overdue open sessions (>= ${this.missingClockoutHours}h) are eligible for missing-clock-out correction`,
            );
          }

          const existingPending = await tx.correctionRequest.findFirst({
            where: { sessionId: session.id, status: CorrectionStatus.PENDING },
          });
          if (existingPending) {
            throwCorrectionConflict(
              'CORRECTION_ALREADY_PENDING',
              'A pending correction request already exists for this session',
            );
          }

          const proposedStart = dto.proposedStart
            ? new Date(dto.proposedStart)
            : session.currentStart;
          const proposedEnd = dto.proposedEnd ? new Date(dto.proposedEnd) : session.currentEnd;

          if (proposedEnd === null) {
            throwCorrectionBadRequest(
              'INVALID_CORRECTION_INTERVAL',
              'proposedEnd is required when correcting an open attendance session',
            );
          }

          if (
            proposedStart.getTime() === session.currentStart.getTime() &&
            session.currentEnd !== null &&
            proposedEnd.getTime() === session.currentEnd.getTime()
          ) {
            throwCorrectionBadRequest(
              'INVALID_CORRECTION_INTERVAL',
              'Proposed timestamps must differ from the current effective timestamps',
            );
          }

          await this.validateProposedInterval(
            tx,
            session.employeeId,
            session.id,
            proposedStart,
            proposedEnd,
            session.breaks,
            now,
          );

          const created = await tx.correctionRequest.create({
            data: {
              sessionId: session.id,
              requesterId: actor.id,
              baseVersion: session.version,
              beforeStart: session.currentStart,
              beforeEnd: session.currentEnd,
              proposedStart,
              proposedEnd,
              reason: dto.reason,
              status: CorrectionStatus.PENDING,
            },
          });

          await tx.auditEvent.create({
            data: {
              actorId: actor.id,
              sessionId: session.id,
              correctionId: created.id,
              action: 'CORRECTION_REQUESTED',
              before: {
                originalStart: session.originalStart.toISOString(),
                originalEnd: session.originalEnd ? session.originalEnd.toISOString() : null,
                currentStart: session.currentStart.toISOString(),
                currentEnd: session.currentEnd ? session.currentEnd.toISOString() : null,
                version: session.version,
              },
              after: {
                proposedStart: proposedStart.toISOString(),
                proposedEnd: proposedEnd.toISOString(),
                reason: dto.reason,
                baseVersion: session.version,
              },
            },
          });

          return created.id;
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );

      return this.getCorrectionById(actor, createdId);
    } catch (err) {
      this.mapDatabaseError(err);
    }
  }

  async listCorrections(
    actor: AuthenticatedUser,
    query: ListCorrectionsQueryDto,
  ): Promise<CorrectionListResponseDto> {
    const timezone = assertValidTimezone(query.timezone ?? this.defaultTimezone);
    const { startUtc, endExclusiveUtc } = localDateBoundsToUtc(query.from, query.to, timezone);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const where: Prisma.CorrectionRequestWhereInput = {};

    if (actor.role === Role.MANAGER) {
      where.requester = { teamId: actor.teamId };
    } else {
      where.requesterId = actor.id;
    }

    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }

    if (startUtc || endExclusiveUtc) {
      where.createdAt = {
        ...(startUtc ? { gte: startUtc } : {}),
        ...(endExclusiveUtc ? { lt: endExclusiveUtc } : {}),
      };
    }

    const [total, items] = await Promise.all([
      this.prisma.correctionRequest.count({ where }),
      this.prisma.correctionRequest.findMany({
        where,
        include: {
          requester: { include: { team: true } },
          reviewer: true,
          session: { include: { breaks: { orderBy: { start: 'asc' } } } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      page,
      pageSize,
      total,
      items: items.map((i) => this.toCorrectionItemDto(i)),
    };
  }

  async getCorrectionById(
    actor: AuthenticatedUser,
    correctionId: string,
  ): Promise<CorrectionItemDto> {
    const item = await this.prisma.correctionRequest.findUnique({
      where: { id: correctionId },
      include: {
        requester: { include: { team: true } },
        reviewer: true,
        session: { include: { breaks: { orderBy: { start: 'asc' } } } },
      },
    });

    if (!item) {
      throw new NotFoundException('Correction request not found');
    }

    assertTeamReadAccess(actor, { id: item.requesterId, teamId: item.requester.teamId });
    return this.toCorrectionItemDto(item);
  }

  async approveCorrection(
    actor: AuthenticatedUser,
    correctionId: string,
    dto: ApproveCorrectionDto,
  ): Promise<CorrectionItemDto> {
    try {
      await this.prisma.$transaction(
        async (tx) => {
          const initial = await tx.correctionRequest.findUnique({
            where: { id: correctionId },
            include: {
              requester: true,
              session: true,
            },
          });
          if (!initial) {
            throw new NotFoundException('Correction request not found');
          }

          assertCanReviewCorrection(actor, {
            id: initial.requesterId,
            teamId: initial.requester.teamId,
          });

          await acquireEmployeeLock(tx, initial.session.employeeId);

          const now = this.clockService.now();
          const [current, freshReviewer] = await Promise.all([
            tx.correctionRequest.findUnique({
              where: { id: correctionId },
              include: {
                requester: true,
                session: { include: { breaks: { orderBy: { start: 'asc' } } } },
              },
            }),
            tx.employee.findUnique({
              where: { id: actor.id },
              include: { team: true },
            }),
          ]);
          if (!current) {
            throw new NotFoundException('Correction request not found');
          }
          if (!freshReviewer) {
            throw new NotFoundException('Reviewer account not found');
          }

          assertCanReviewCorrection(
            {
              id: freshReviewer.id,
              email: freshReviewer.email,
              name: freshReviewer.name,
              role: freshReviewer.role,
              teamId: freshReviewer.teamId,
              teamName: freshReviewer.team.name,
            },
            {
              id: current.requesterId,
              teamId: current.requester.teamId,
            },
          );

          if (current.status !== CorrectionStatus.PENDING) {
            throwCorrectionConflict(
              'CORRECTION_ALREADY_REVIEWED',
              'Correction request has already been reviewed',
            );
          }

          if (current.session.version !== current.baseVersion) {
            throwCorrectionConflict(
              'STALE_CORRECTION',
              'Attendance session has changed since this correction was submitted',
            );
          }

          await this.validateProposedInterval(
            tx,
            current.session.employeeId,
            current.session.id,
            current.proposedStart,
            current.proposedEnd,
            current.session.breaks,
            now,
          );

          const updatedSession = await tx.attendanceSession.update({
            where: { id: current.session.id },
            data: {
              currentStart: current.proposedStart,
              currentEnd: current.proposedEnd,
              version: current.session.version + 1,
            },
          });

          await tx.correctionRequest.update({
            where: { id: current.id },
            data: {
              status: CorrectionStatus.APPROVED,
              reviewerId: actor.id,
              reviewNote: dto.reviewNote ?? null,
              reviewedAt: now,
            },
          });

          const workedMinutes = calculateWorkedMinutes(
            updatedSession.currentStart,
            updatedSession.currentEnd,
            current.session.breaks,
          );

          await tx.auditEvent.create({
            data: {
              actorId: actor.id,
              sessionId: updatedSession.id,
              correctionId: current.id,
              action: 'CORRECTION_APPROVED',
              before: {
                originalStart: current.session.originalStart.toISOString(),
                originalEnd: current.session.originalEnd
                  ? current.session.originalEnd.toISOString()
                  : null,
                currentStart: current.session.currentStart.toISOString(),
                currentEnd: current.session.currentEnd
                  ? current.session.currentEnd.toISOString()
                  : null,
                version: current.session.version,
              },
              after: {
                currentStart: updatedSession.currentStart.toISOString(),
                currentEnd: updatedSession.currentEnd!.toISOString(),
                version: updatedSession.version,
                workedMinutes,
                missingOriginalClockOutRecovered: current.session.originalEnd === null,
                reviewNote: dto.reviewNote ?? null,
              },
            },
          });
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );

      return this.getCorrectionById(actor, correctionId);
    } catch (err) {
      this.mapDatabaseError(err);
    }
  }

  async rejectCorrection(
    actor: AuthenticatedUser,
    correctionId: string,
    dto: RejectCorrectionDto,
  ): Promise<CorrectionItemDto> {
    try {
      await this.prisma.$transaction(
        async (tx) => {
          const initial = await tx.correctionRequest.findUnique({
            where: { id: correctionId },
            include: {
              requester: true,
              session: true,
            },
          });
          if (!initial) {
            throw new NotFoundException('Correction request not found');
          }

          assertCanReviewCorrection(actor, {
            id: initial.requesterId,
            teamId: initial.requester.teamId,
          });

          await acquireEmployeeLock(tx, initial.session.employeeId);

          const now = this.clockService.now();
          const [current, freshReviewer] = await Promise.all([
            tx.correctionRequest.findUnique({
              where: { id: correctionId },
              include: {
                requester: true,
                session: true,
              },
            }),
            tx.employee.findUnique({
              where: { id: actor.id },
              include: { team: true },
            }),
          ]);
          if (!current) {
            throw new NotFoundException('Correction request not found');
          }
          if (!freshReviewer) {
            throw new NotFoundException('Reviewer account not found');
          }

          assertCanReviewCorrection(
            {
              id: freshReviewer.id,
              email: freshReviewer.email,
              name: freshReviewer.name,
              role: freshReviewer.role,
              teamId: freshReviewer.teamId,
              teamName: freshReviewer.team.name,
            },
            {
              id: current.requesterId,
              teamId: current.requester.teamId,
            },
          );

          if (current.status !== CorrectionStatus.PENDING) {
            throwCorrectionConflict(
              'CORRECTION_ALREADY_REVIEWED',
              'Correction request has already been reviewed',
            );
          }

          await tx.correctionRequest.update({
            where: { id: current.id },
            data: {
              status: CorrectionStatus.REJECTED,
              reviewerId: actor.id,
              reviewNote: dto.reviewNote,
              reviewedAt: now,
            },
          });

          await tx.auditEvent.create({
            data: {
              actorId: actor.id,
              sessionId: current.session.id,
              correctionId: current.id,
              action: 'CORRECTION_REJECTED',
              before: {
                currentStart: current.session.currentStart.toISOString(),
                currentEnd: current.session.currentEnd
                  ? current.session.currentEnd.toISOString()
                  : null,
                version: current.session.version,
              },
              after: {
                currentStart: current.session.currentStart.toISOString(),
                currentEnd: current.session.currentEnd
                  ? current.session.currentEnd.toISOString()
                  : null,
                version: current.session.version,
                reviewNote: dto.reviewNote,
              },
            },
          });
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );

      return this.getCorrectionById(actor, correctionId);
    } catch (err) {
      this.mapDatabaseError(err);
    }
  }

  async getAttendanceAudit(
    actor: AuthenticatedUser,
    sessionId: string,
  ): Promise<AttendanceAuditResponseDto> {
    const session = await this.prisma.attendanceSession.findUnique({
      where: { id: sessionId },
      include: { employee: true },
    });
    if (!session) {
      throw new NotFoundException('Attendance session not found');
    }

    assertTeamReadAccess(actor, {
      id: session.employeeId,
      teamId: session.employee.teamId,
    });

    const events = await this.prisma.auditEvent.findMany({
      where: { sessionId },
      include: {
        actor: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    return {
      sessionId,
      events: events.map((e) => ({
        id: e.id,
        action: e.action,
        createdAt: e.createdAt.toISOString(),
        sessionId: e.sessionId,
        correctionId: e.correctionId ?? null,
        actor: e.actor,
        before: e.before,
        after: e.after,
      })),
    };
  }
}
