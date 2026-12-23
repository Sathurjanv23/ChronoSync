import { HttpException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AttendanceSession, Break, Prisma } from '@prisma/client';
import { ClockService } from '../common/clock/clock.service';
import { acquireEmployeeLock } from '../common/locking/employee-lock';
import {
  assertValidTimezone,
  calculateBreakDurationMs,
  calculateProvisionalElapsed,
  calculateWorkedMinutes,
  localDateBoundsToUtc,
  toLocalDateString,
} from '../common/time/time-calculations';
import { PrismaService } from '../prisma/prisma.service';
import {
  AttendanceHistoryStatus,
  AttendanceState,
  throwAttendanceBadRequest,
  throwAttendanceConflict,
} from './attendance.types';
import { AttendanceHistoryQueryDto } from './dto/attendance-history-query.dto';
import {
  ActiveAttendanceResponseDto,
  AttendanceHistoryItemDto,
  AttendanceHistoryResponseDto,
  ClockOutResponseDto,
} from './dto/attendance-response.dto';

const TRANSACTION_TIMEOUT_MS = 10_000;

@Injectable()
export class AttendanceService {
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

  private buildActiveResponse(
    session: AttendanceSession | null,
    breaks: Break[],
    asOf: Date,
  ): ActiveAttendanceResponseDto {
    if (!session) {
      return {
        state: 'IDLE',
        sessionId: null,
        originalStart: null,
        currentStart: null,
        activeBreak: null,
        completedBreakMinutes: 0,
        completedBreakMilliseconds: 0,
        asOf: asOf.toISOString(),
        provisionalElapsedMinutes: 0,
        provisionalElapsedMilliseconds: 0,
        provisionalNetMinutes: 0,
        provisionalNetMilliseconds: 0,
        missingClockOutWarning: false,
      };
    }

    const openBreak = breaks.find((b) => b.end === null) ?? null;
    const state: AttendanceState = openBreak ? 'ON_BREAK' : 'WORKING';
    const provisional = calculateProvisionalElapsed(session.currentStart, asOf, breaks);
    const elapsedMs = provisional.elapsedMilliseconds;
    const missingClockOutWarning = elapsedMs >= this.missingClockoutHours * 3_600_000;

    return {
      state,
      sessionId: session.id,
      originalStart: session.originalStart.toISOString(),
      currentStart: session.currentStart.toISOString(),
      activeBreak: openBreak ? { id: openBreak.id, start: openBreak.start.toISOString() } : null,
      completedBreakMinutes: provisional.completedBreakMinutes,
      completedBreakMilliseconds: provisional.completedBreakMilliseconds,
      asOf: asOf.toISOString(),
      provisionalElapsedMinutes: provisional.elapsedMinutes,
      provisionalElapsedMilliseconds: provisional.elapsedMilliseconds,
      provisionalNetMinutes: provisional.netWorkingMinutes,
      provisionalNetMilliseconds: provisional.netWorkingMilliseconds,
      missingClockOutWarning,
    };
  }

  private mapDatabaseError(err: unknown): never {
    if (err instanceof HttpException) {
      throw err;
    }

    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002' || err.code === 'P2034') {
        throwAttendanceConflict(
          'ATTENDANCE_CONFLICT',
          'Attendance state conflict; please refresh and retry',
        );
      }
    }

    const message = err instanceof Error ? err.message : '';
    if (message.includes('23P01') || message.includes('23505')) {
      throwAttendanceConflict(
        'ATTENDANCE_CONFLICT',
        'Attendance state conflict; please refresh and retry',
      );
    }
    if (message.includes('23514')) {
      throwAttendanceBadRequest(
        'INVALID_TIME_INTERVAL',
        'Invalid attendance or break time interval',
      );
    }

    throw err;
  }

  async clockIn(employeeId: string): Promise<ActiveAttendanceResponseDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await acquireEmployeeLock(tx, employeeId);
          const now = this.clockService.now();

          const active = await tx.attendanceSession.findFirst({
            where: { employeeId, currentEnd: null },
          });
          if (active) {
            throwAttendanceConflict(
              'ACTIVE_SESSION_EXISTS',
              'An active attendance session already exists',
            );
          }

          const created = await tx.attendanceSession.create({
            data: {
              employeeId,
              originalStart: now,
              originalEnd: null,
              currentStart: now,
              currentEnd: null,
              version: 1,
            },
          });

          await tx.auditEvent.create({
            data: {
              actorId: employeeId,
              sessionId: created.id,
              action: 'CLOCK_IN',
              before: {},
              after: {
                currentStart: created.currentStart.toISOString(),
                currentEnd: null,
                version: created.version,
              },
            },
          });

          return this.buildActiveResponse(created, [], now);
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );
    } catch (err) {
      this.mapDatabaseError(err);
    }
  }

  async breakStart(employeeId: string): Promise<ActiveAttendanceResponseDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await acquireEmployeeLock(tx, employeeId);
          const now = this.clockService.now();

          const session = await tx.attendanceSession.findFirst({
            where: { employeeId, currentEnd: null },
            include: { breaks: { orderBy: { start: 'asc' } } },
          });
          if (!session) {
            throwAttendanceConflict(
              'NO_ACTIVE_SESSION',
              'Cannot start a break without an active attendance session',
            );
          }

          if (session.breaks.some((b) => b.end === null)) {
            throwAttendanceConflict(
              'ACTIVE_BREAK_EXISTS',
              'A break is already active for the current session',
            );
          }

          if (now.getTime() < session.currentStart.getTime()) {
            throwAttendanceBadRequest(
              'INVALID_TIME_INTERVAL',
              'Break start cannot precede session start',
            );
          }

          if (session.breaks.some((b) => b.end !== null && b.end.getTime() > now.getTime())) {
            throwAttendanceConflict(
              'ATTENDANCE_CONFLICT',
              'Break start overlaps an existing break interval',
            );
          }

          const createdBreak = await tx.break.create({
            data: {
              sessionId: session.id,
              start: now,
              end: null,
            },
          });

          await tx.attendanceSession.update({
            where: { id: session.id },
            data: { version: { increment: 1 } },
          });

          await tx.auditEvent.create({
            data: {
              actorId: employeeId,
              sessionId: session.id,
              action: 'BREAK_START',
              before: { openBreakId: null },
              after: {
                breakId: createdBreak.id,
                start: createdBreak.start.toISOString(),
                end: null,
              },
            },
          });

          return this.buildActiveResponse(session, [...session.breaks, createdBreak], now);
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );
    } catch (err) {
      this.mapDatabaseError(err);
    }
  }

  async breakEnd(employeeId: string): Promise<ActiveAttendanceResponseDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await acquireEmployeeLock(tx, employeeId);
          const now = this.clockService.now();

          const session = await tx.attendanceSession.findFirst({
            where: { employeeId, currentEnd: null },
            include: { breaks: { orderBy: { start: 'asc' } } },
          });
          if (!session) {
            throwAttendanceConflict('NO_ACTIVE_SESSION', 'No active attendance session found');
          }

          const openBreak = session.breaks.find((b) => b.end === null);
          if (!openBreak) {
            throwAttendanceConflict('NO_ACTIVE_BREAK', 'No active break to end');
          }

          if (now.getTime() <= openBreak.start.getTime()) {
            throwAttendanceBadRequest(
              'INVALID_TIME_INTERVAL',
              'Break end must be strictly after break start',
            );
          }

          const closedBreak = await tx.break.update({
            where: { id: openBreak.id },
            data: { end: now },
          });

          await tx.attendanceSession.update({
            where: { id: session.id },
            data: { version: { increment: 1 } },
          });

          await tx.auditEvent.create({
            data: {
              actorId: employeeId,
              sessionId: session.id,
              action: 'BREAK_END',
              before: {
                breakId: openBreak.id,
                start: openBreak.start.toISOString(),
                end: null,
              },
              after: {
                breakId: closedBreak.id,
                start: closedBreak.start.toISOString(),
                end: now.toISOString(),
              },
            },
          });

          const updatedBreaks = session.breaks.map((b) =>
            b.id === closedBreak.id ? closedBreak : b,
          );
          return this.buildActiveResponse(session, updatedBreaks, now);
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );
    } catch (err) {
      this.mapDatabaseError(err);
    }
  }

  async clockOut(employeeId: string): Promise<ClockOutResponseDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await acquireEmployeeLock(tx, employeeId);
          const now = this.clockService.now();

          const session = await tx.attendanceSession.findFirst({
            where: { employeeId, currentEnd: null },
            include: { breaks: { orderBy: { start: 'asc' } } },
          });
          if (!session) {
            throwAttendanceConflict(
              'NO_ACTIVE_SESSION',
              'Cannot clock out without an active attendance session',
            );
          }

          if (session.breaks.some((b) => b.end === null)) {
            throwAttendanceConflict(
              'BREAK_MUST_END_BEFORE_CLOCK_OUT',
              'Active break must be ended before clocking out',
            );
          }

          const workedMinutes = calculateWorkedMinutes(session.currentStart, now, session.breaks);
          const { closedBreakMs } = calculateBreakDurationMs(session.breaks);
          const breakMinutes = Math.floor(closedBreakMs / 60_000);

          const updated = await tx.attendanceSession.update({
            where: { id: session.id },
            data: {
              originalEnd: session.originalEnd ?? now,
              currentEnd: now,
              version: session.version + 1,
            },
          });

          await tx.auditEvent.create({
            data: {
              actorId: employeeId,
              sessionId: updated.id,
              action: 'CLOCK_OUT',
              before: {
                currentStart: session.currentStart.toISOString(),
                currentEnd: null,
                version: session.version,
              },
              after: {
                currentStart: updated.currentStart.toISOString(),
                currentEnd: now.toISOString(),
                version: updated.version,
                workedMinutes,
              },
            },
          });

          return {
            sessionId: updated.id,
            originalStart: updated.originalStart.toISOString(),
            originalEnd: updated.originalEnd!.toISOString(),
            currentStart: updated.currentStart.toISOString(),
            currentEnd: updated.currentEnd!.toISOString(),
            version: updated.version,
            breakMinutes,
            workedMinutes: workedMinutes!,
            state: 'IDLE',
          };
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );
    } catch (err) {
      this.mapDatabaseError(err);
    }
  }

  async getActive(employeeId: string): Promise<ActiveAttendanceResponseDto> {
    const asOf = this.clockService.now();
    const session = await this.prisma.attendanceSession.findFirst({
      where: { employeeId, currentEnd: null },
      include: { breaks: { orderBy: { start: 'asc' } } },
    });
    return this.buildActiveResponse(session, session?.breaks ?? [], asOf);
  }

  async getHistory(
    employeeId: string,
    query: AttendanceHistoryQueryDto,
  ): Promise<AttendanceHistoryResponseDto> {
    const timezone = assertValidTimezone(query.timezone ?? this.defaultTimezone);
    const { startUtc, endExclusiveUtc } = localDateBoundsToUtc(query.from, query.to, timezone);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const statusFilter = query.status ?? 'ALL';

    const now = this.clockService.now();
    const overdueCutoff = new Date(now.getTime() - this.missingClockoutHours * 3_600_000);

    const where: Prisma.AttendanceSessionWhereInput = {
      employeeId,
      ...(startUtc || endExclusiveUtc
        ? {
            currentStart: {
              ...(startUtc ? { gte: startUtc } : {}),
              ...(endExclusiveUtc ? { lt: endExclusiveUtc } : {}),
            },
          }
        : {}),
    };

    if (statusFilter === 'COMPLETED') {
      where.currentEnd = { not: null };
    } else if (statusFilter === 'ACTIVE') {
      where.currentEnd = null;
      where.currentStart = {
        ...(typeof where.currentStart === 'object' && where.currentStart ? where.currentStart : {}),
        gt: overdueCutoff,
      };
    } else if (statusFilter === 'OVERDUE') {
      where.currentEnd = null;
      where.currentStart = {
        ...(typeof where.currentStart === 'object' && where.currentStart ? where.currentStart : {}),
        lte: overdueCutoff,
      };
    }

    const [total, sessions] = await Promise.all([
      this.prisma.attendanceSession.count({ where }),
      this.prisma.attendanceSession.findMany({
        where,
        include: {
          breaks: { orderBy: { start: 'asc' } },
          correctionRequests: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { status: true },
          },
        },
        orderBy: [{ currentStart: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const items: AttendanceHistoryItemDto[] = sessions.map((session) => {
      let status: AttendanceHistoryStatus;
      if (session.currentEnd !== null) {
        status = 'COMPLETED';
      } else if (session.currentStart.getTime() <= overdueCutoff.getTime()) {
        status = 'OVERDUE';
      } else {
        status = 'ACTIVE';
      }

      const { closedBreakMs } = calculateBreakDurationMs(session.breaks);
      const breakMinutes = Math.floor(closedBreakMs / 60_000);
      const workedMinutes =
        session.currentEnd !== null && !session.breaks.some((b) => b.end === null)
          ? calculateWorkedMinutes(session.currentStart, session.currentEnd, session.breaks)
          : null;

      return {
        id: session.id,
        localDate: toLocalDateString(session.currentStart, timezone),
        status,
        originalStart: session.originalStart.toISOString(),
        originalEnd: session.originalEnd ? session.originalEnd.toISOString() : null,
        currentStart: session.currentStart.toISOString(),
        currentEnd: session.currentEnd ? session.currentEnd.toISOString() : null,
        version: session.version,
        breakMinutes,
        workedMinutes,
        correctionStatus: session.correctionRequests[0]?.status ?? null,
      };
    });

    return {
      timezone,
      page,
      pageSize,
      total,
      items,
    };
  }
}
