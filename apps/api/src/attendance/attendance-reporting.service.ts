import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CorrectionStatus, Prisma, Role } from '@prisma/client';
import { DateTime } from 'luxon';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ClockService } from '../common/clock/clock.service';
import {
  assertValidTimezone,
  calculateBreakDurationMs,
  calculateWorkedMinutes,
  localDateBoundsToUtc,
  toLocalDateString,
} from '../common/time/time-calculations';
import { PrismaService } from '../prisma/prisma.service';
import { AttendanceHistoryStatus } from './attendance.types';
import { buildAttendanceCsv } from './csv-export.util';
import { AttendanceHistoryQueryDto } from './dto/attendance-history-query.dto';
import { AttendanceReportQueryDto } from './dto/attendance-report-query.dto';
import {
  CanonicalReportRowDto,
  DailyEmployeeTotalDto,
  ReportSummaryTotalsDto,
  TeamAttendanceReportResponseDto,
  TeamMemberOptionDto,
} from './dto/attendance-report-response.dto';
import { AttendanceHistoryResponseDto } from './dto/attendance-response.dto';

export const MAX_REPORT_RANGE_DAYS = 93;

@Injectable()
export class AttendanceReportingService {
  private readonly defaultTimezone: string;
  private readonly missingClockoutHours: number;
  private readonly maxExportRows: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clockService: ClockService,
    private readonly configService: ConfigService,
  ) {
    this.defaultTimezone = this.configService.get<string>('DEFAULT_TIMEZONE', 'Asia/Colombo');
    this.missingClockoutHours = Number(this.configService.get('MISSING_CLOCKOUT_HOURS', 16));
    this.maxExportRows = Number(this.configService.get('EXPORT_MAX_ROWS', 5000));
  }

  private formatLocalIso(instant: Date, timezone: string): string {
    return DateTime.fromJSDate(instant, { zone: 'utc' }).setZone(timezone).toISO()!;
  }

  private validateDateRangeSpan(from?: string, to?: string): void {
    if (!from || !to) {
      return;
    }
    const start = DateTime.fromISO(from, { zone: 'utc' });
    const end = DateTime.fromISO(to, { zone: 'utc' });
    if (start.isValid && end.isValid && end.diff(start, 'days').days > MAX_REPORT_RANGE_DAYS) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'INVALID_TIME_INTERVAL',
        message: `Date range cannot exceed ${MAX_REPORT_RANGE_DAYS} days`,
      });
    }
  }

  private async loadCanonicalReport(
    actor: AuthenticatedUser,
    query: AttendanceReportQueryDto,
    scope: 'TEAM' | 'EXPORT' | 'SELF_HISTORY',
    maxRows?: number,
  ): Promise<{
    teamId: string;
    teamName: string;
    teamMembers: TeamMemberOptionDto[];
    timezone: string;
    asOf: Date;
    rows: CanonicalReportRowDto[];
    summary: ReportSummaryTotalsDto;
    dailyTotals: DailyEmployeeTotalDto[];
  }> {
    const timezone = assertValidTimezone(query.timezone ?? this.defaultTimezone);
    this.validateDateRangeSpan(query.from, query.to);
    const { startUtc, endExclusiveUtc } = localDateBoundsToUtc(query.from, query.to, timezone);

    const statusFilter = query.status ?? 'ALL';
    const correctionFilter = query.correctionStatus ?? 'ALL';
    const asOf = this.clockService.now();
    const overdueCutoff = new Date(asOf.getTime() - this.missingClockoutHours * 3_600_000);

    return this.prisma.$transaction(
      async (tx) => {
        let targetEmployeeId: string | undefined;
        let targetTeamId: string = actor.teamId;
        let targetTeamName: string = actor.teamName;

        if (actor.role === Role.EMPLOYEE) {
          if (scope === 'TEAM') {
            throw new ForbiddenException('Manager role is required for team reporting');
          }
          if (query.employeeId && query.employeeId !== actor.id) {
            throw new ForbiddenException('Employees can only export their own attendance');
          }
          targetEmployeeId = actor.id;
        } else {
          // MANAGER
          if (query.employeeId) {
            const targetEmp = await tx.employee.findUnique({
              where: { id: query.employeeId },
              select: { id: true, teamId: true },
            });
            if (!targetEmp || targetEmp.teamId !== actor.teamId) {
              throw new ForbiddenException('Target employee is outside your authorized team scope');
            }
            targetEmployeeId = targetEmp.id;
          }
          const team = await tx.team.findUnique({
            where: { id: actor.teamId },
            select: { id: true, name: true },
          });
          if (team) {
            targetTeamId = team.id;
            targetTeamName = team.name;
          }
        }

        const where: Prisma.AttendanceSessionWhereInput = targetEmployeeId
          ? { employeeId: targetEmployeeId }
          : { employee: { teamId: actor.teamId } };

        if (startUtc || endExclusiveUtc) {
          where.currentStart = {
            ...(startUtc ? { gte: startUtc } : {}),
            ...(endExclusiveUtc ? { lt: endExclusiveUtc } : {}),
          };
        }

        if (statusFilter === 'COMPLETED') {
          where.currentEnd = { not: null };
        } else if (statusFilter === 'ACTIVE') {
          where.currentEnd = null;
          where.currentStart = {
            ...(typeof where.currentStart === 'object' && where.currentStart
              ? where.currentStart
              : {}),
            gt: overdueCutoff,
          };
        } else if (statusFilter === 'OVERDUE') {
          where.currentEnd = null;
          where.currentStart = {
            ...(typeof where.currentStart === 'object' && where.currentStart
              ? where.currentStart
              : {}),
            lte: overdueCutoff,
          };
        }

        const sessions = await tx.attendanceSession.findMany({
          where,
          include: {
            employee: { include: { team: true } },
            breaks: { orderBy: { start: 'asc' } },
            correctionRequests: {
              orderBy: { createdAt: 'desc' },
              select: { status: true },
            },
          },
          orderBy: [{ currentStart: 'desc' }, { id: 'desc' }],
        });

        const projected: CanonicalReportRowDto[] = [];

        for (const session of sessions) {
          const latestCorrectionStatus: CorrectionStatus | null =
            session.correctionRequests[0]?.status ?? null;
          const hasApprovedCorrection = session.correctionRequests.some(
            (c) => c.status === CorrectionStatus.APPROVED,
          );

          if (correctionFilter === 'NONE' && latestCorrectionStatus !== null) {
            continue;
          }
          if (
            correctionFilter !== 'ALL' &&
            correctionFilter !== 'NONE' &&
            latestCorrectionStatus !== correctionFilter
          ) {
            continue;
          }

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

          const localDate = toLocalDateString(session.currentStart, timezone);

          projected.push({
            id: session.id,
            employeeId: session.employeeId,
            employeeName: session.employee.name,
            teamId: session.employee.teamId,
            teamName: session.employee.team.name,
            localDate,
            timezone,
            originalStart: session.originalStart.toISOString(),
            originalEnd: session.originalEnd ? session.originalEnd.toISOString() : null,
            currentStart: session.currentStart.toISOString(),
            currentEnd: session.currentEnd ? session.currentEnd.toISOString() : null,
            originalLocalStart: this.formatLocalIso(session.originalStart, timezone),
            originalLocalEnd: session.originalEnd
              ? this.formatLocalIso(session.originalEnd, timezone)
              : null,
            effectiveLocalStart: this.formatLocalIso(session.currentStart, timezone),
            effectiveLocalEnd: session.currentEnd
              ? this.formatLocalIso(session.currentEnd, timezone)
              : null,
            version: session.version,
            breakMinutes,
            workedMinutes,
            status,
            isIncomplete: session.currentEnd === null,
            isOverdue: status === 'OVERDUE',
            missingOriginalClockOut: session.originalEnd === null,
            correctionStatus: latestCorrectionStatus,
            hasApprovedCorrection,
          });

          if (maxRows !== undefined && projected.length > maxRows) {
            throw new BadRequestException({
              statusCode: 400,
              error: 'Bad Request',
              code: 'REPORT_EXPORT_LIMIT_EXCEEDED',
              message: `Export exceeds the maximum allowed limit of ${maxRows} rows. Narrow the date range or filters.`,
            });
          }
        }

        // Compute full-dataset summary totals and daily employee aggregates
        let completedCount = 0;
        let activeCount = 0;
        let overdueCount = 0;
        let finalizedMinutesSum = 0;
        let totalBreakMinutes = 0;
        let pendingCorrectionCount = 0;
        let approvedCorrectedSessionCount = 0;

        const dailyMap = new Map<
          string,
          {
            localDate: string;
            employeeId: string;
            employeeName: string;
            sessionCount: number;
            completedCount: number;
            incompleteCount: number;
            breakMinutes: number;
            workedMinutesSum: number;
          }
        >();

        for (const row of projected) {
          if (row.status === 'COMPLETED') completedCount += 1;
          else if (row.status === 'ACTIVE') activeCount += 1;
          else overdueCount += 1;

          if (row.workedMinutes !== null) {
            finalizedMinutesSum += row.workedMinutes;
          }
          totalBreakMinutes += row.breakMinutes;
          if (row.correctionStatus === CorrectionStatus.PENDING) pendingCorrectionCount += 1;
          if (row.hasApprovedCorrection) approvedCorrectedSessionCount += 1;

          const dayKey = `${row.localDate}::${row.employeeId}`;
          const existing = dailyMap.get(dayKey);
          if (!existing) {
            dailyMap.set(dayKey, {
              localDate: row.localDate,
              employeeId: row.employeeId,
              employeeName: row.employeeName,
              sessionCount: 1,
              completedCount: row.workedMinutes !== null ? 1 : 0,
              incompleteCount: row.workedMinutes === null ? 1 : 0,
              breakMinutes: row.breakMinutes,
              workedMinutesSum: row.workedMinutes ?? 0,
            });
          } else {
            existing.sessionCount += 1;
            if (row.workedMinutes !== null) {
              existing.completedCount += 1;
              existing.workedMinutesSum += row.workedMinutes;
            } else {
              existing.incompleteCount += 1;
            }
            existing.breakMinutes += row.breakMinutes;
          }
        }

        const dailyTotals: DailyEmployeeTotalDto[] = [...dailyMap.values()]
          .sort((a, b) => {
            if (a.localDate !== b.localDate) return b.localDate.localeCompare(a.localDate);
            const nameCmp = a.employeeName.localeCompare(b.employeeName);
            if (nameCmp !== 0) return nameCmp;
            return a.employeeId.localeCompare(b.employeeId);
          })
          .map((d) => ({
            localDate: d.localDate,
            employeeId: d.employeeId,
            employeeName: d.employeeName,
            sessionCount: d.sessionCount,
            completedCount: d.completedCount,
            incompleteCount: d.incompleteCount,
            breakMinutes: d.breakMinutes,
            workedMinutes: d.completedCount > 0 ? d.workedMinutesSum : null,
          }));

        return {
          teamId: targetTeamId,
          teamName: targetTeamName,
          teamMembers:
            scope === 'TEAM'
              ? await tx.employee.findMany({
                  where: { teamId: targetTeamId },
                  select: { id: true, name: true },
                  orderBy: { name: 'asc' },
                })
              : [],
          timezone,
          asOf,
          rows: projected,
          summary: {
            totalRecords: projected.length,
            completedCount,
            activeCount,
            overdueCount,
            incompleteCount: activeCount + overdueCount,
            totalWorkedMinutes: completedCount > 0 ? finalizedMinutesSum : null,
            totalBreakMinutes,
            pendingCorrectionCount,
            approvedCorrectedSessionCount,
          },
          dailyTotals,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async getEmployeeHistory(
    actor: AuthenticatedUser,
    query: AttendanceHistoryQueryDto,
  ): Promise<AttendanceHistoryResponseDto> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const report = await this.loadCanonicalReport(
      actor,
      {
        from: query.from,
        to: query.to,
        timezone: query.timezone,
        status: query.status,
        correctionStatus: query.correctionStatus,
        employeeId: actor.id,
        page,
        pageSize,
      },
      'SELF_HISTORY',
    );

    const offset = (page - 1) * pageSize;
    const paged = report.rows.slice(offset, offset + pageSize);

    return {
      timezone: report.timezone,
      page,
      pageSize,
      total: report.rows.length,
      items: paged.map((row) => ({
        id: row.id,
        localDate: row.localDate,
        status: row.status,
        originalStart: row.originalStart,
        originalEnd: row.originalEnd,
        currentStart: row.currentStart,
        currentEnd: row.currentEnd,
        version: row.version,
        breakMinutes: row.breakMinutes,
        workedMinutes: row.workedMinutes,
        correctionStatus: row.correctionStatus,
      })),
    };
  }

  async getTeamReport(
    actor: AuthenticatedUser,
    query: AttendanceReportQueryDto,
  ): Promise<TeamAttendanceReportResponseDto> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;

    const report = await this.loadCanonicalReport(actor, query, 'TEAM');
    const offset = (page - 1) * pageSize;

    return {
      teamId: report.teamId,
      teamName: report.teamName,
      teamMembers: report.teamMembers,
      timezone: report.timezone,
      asOf: report.asOf.toISOString(),
      page,
      pageSize,
      total: report.rows.length,
      summary: report.summary,
      dailyTotals: report.dailyTotals,
      items: report.rows.slice(offset, offset + pageSize),
    };
  }

  async exportCsv(
    actor: AuthenticatedUser,
    query: AttendanceReportQueryDto,
  ): Promise<{ filename: string; csv: string }> {
    const report = await this.loadCanonicalReport(actor, query, 'EXPORT', this.maxExportRows);

    const csv = buildAttendanceCsv(report.rows);
    const scopeLabel = actor.role === Role.MANAGER ? 'team' : 'self';
    const dateStamp = toLocalDateString(report.asOf, report.timezone);
    const filename = `chronosync-attendance-${scopeLabel}-${dateStamp}.csv`;

    return { filename, csv };
  }
}
