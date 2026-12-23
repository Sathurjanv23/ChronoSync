import { BadRequestException } from '@nestjs/common';
import { DateTime, IANAZone } from 'luxon';

export interface BreakInterval {
  start: Date;
  end: Date | null;
}

export function assertValidTimezone(timezone: string): string {
  const trimmed = timezone.trim();
  if (!trimmed || !IANAZone.isValidZone(trimmed)) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'INVALID_TIME_INTERVAL',
      message: `Invalid IANA timezone identifier: "${timezone}"`,
    });
  }
  return trimmed;
}

export function toLocalDateString(instant: Date, timezone: string): string {
  const zone = assertValidTimezone(timezone);
  const dt = DateTime.fromJSDate(instant, { zone: 'utc' }).setZone(zone);
  if (!dt.isValid) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'INVALID_TIME_INTERVAL',
      message: 'Failed to convert timestamp to local date',
    });
  }
  return dt.toISODate()!;
}

export function localDateBoundsToUtc(
  fromDate?: string,
  toDate?: string,
  timezone = 'Asia/Colombo',
): { startUtc?: Date; endExclusiveUtc?: Date } {
  const zone = assertValidTimezone(timezone);

  let startUtc: Date | undefined;
  let endExclusiveUtc: Date | undefined;

  if (fromDate) {
    const startLocal = DateTime.fromISO(fromDate, { zone }).startOf('day');
    if (!startLocal.isValid) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'INVALID_TIME_INTERVAL',
        message: `Invalid "from" date: "${fromDate}"`,
      });
    }
    startUtc = startLocal.toUTC().toJSDate();
  }

  if (toDate) {
    const endLocalExclusive = DateTime.fromISO(toDate, { zone }).startOf('day').plus({ days: 1 });
    if (!endLocalExclusive.isValid) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'INVALID_TIME_INTERVAL',
        message: `Invalid "to" date: "${toDate}"`,
      });
    }
    endExclusiveUtc = endLocalExclusive.toUTC().toJSDate();
  }

  if (startUtc && endExclusiveUtc && startUtc >= endExclusiveUtc) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'INVALID_TIME_INTERVAL',
      message: '"from" date must be on or before "to" date',
    });
  }

  return { startUtc, endExclusiveUtc };
}

/**
 * Validates that breaks are non-overlapping and computes exact millisecond totals.
 */
export function calculateBreakDurationMs(
  breaks: BreakInterval[],
  asOf?: Date,
): { closedBreakMs: number; openBreakMs: number; totalBreakMs: number } {
  const sorted = [...breaks].sort((a, b) => a.start.getTime() - b.start.getTime());

  let closedBreakMs = 0;
  let openBreakMs = 0;
  let prevEndMs: number | null = null;

  for (const brk of sorted) {
    const startMs = brk.start.getTime();
    if (prevEndMs !== null && startMs < prevEndMs) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'INVALID_TIME_INTERVAL',
        message: 'Overlapping break intervals detected',
      });
    }

    if (brk.end === null) {
      if (asOf) {
        const endMs = asOf.getTime();
        if (endMs < startMs) {
          throw new BadRequestException({
            statusCode: 400,
            error: 'Bad Request',
            code: 'INVALID_TIME_INTERVAL',
            message: 'Open break start cannot be in the future relative to asOf',
          });
        }
        openBreakMs += endMs - startMs;
        prevEndMs = endMs;
      } else {
        prevEndMs = Number.POSITIVE_INFINITY;
      }
    } else {
      const endMs = brk.end.getTime();
      if (endMs <= startMs) {
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: 'INVALID_TIME_INTERVAL',
          message: 'Break end must be strictly after break start',
        });
      }
      closedBreakMs += endMs - startMs;
      prevEndMs = endMs;
    }
  }

  return {
    closedBreakMs,
    openBreakMs,
    totalBreakMs: closedBreakMs + openBreakMs,
  };
}

/**
 * Calculates finalized net working minutes for a completed session:
 * `floor((sessionEnd - sessionStart - sum(break_ms)) / 60000)`.
 * Returns `null` for open/incomplete sessions (`sessionEnd === null`).
 */
export function calculateWorkedMinutes(
  sessionStart: Date,
  sessionEnd: Date | null,
  breaks: BreakInterval[],
): number | null {
  if (sessionEnd === null) {
    return null;
  }

  const startMs = sessionStart.getTime();
  const endMs = sessionEnd.getTime();
  if (endMs < startMs) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'INVALID_TIME_INTERVAL',
      message: 'Session end cannot precede session start',
    });
  }

  for (const brk of breaks) {
    if (brk.end === null) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'BREAK_MUST_END_BEFORE_CLOCK_OUT',
        message: 'All breaks must be closed before finalizing session duration',
      });
    }
    if (brk.start.getTime() < startMs || brk.end.getTime() > endMs) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'INVALID_TIME_INTERVAL',
        message: 'Break interval must be enclosed within the attendance session',
      });
    }
  }

  const { closedBreakMs } = calculateBreakDurationMs(breaks);
  const netMs = endMs - startMs - closedBreakMs;
  if (netMs < 0) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'INVALID_TIME_INTERVAL',
      message: 'Total break duration cannot exceed attendance session duration',
    });
  }

  return Math.floor(netMs / 60_000);
}

/**
 * Calculates provisional live elapsed and net working minutes for an active session.
 * Never persisted or used as finalized report totals.
 */
export function calculateProvisionalElapsed(
  sessionStart: Date,
  asOf: Date,
  breaks: BreakInterval[],
): {
  elapsedMinutes: number;
  netWorkingMinutes: number;
  completedBreakMinutes: number;
  activeBreakMinutes: number;
  elapsedMilliseconds: number;
  netWorkingMilliseconds: number;
  completedBreakMilliseconds: number;
  activeBreakMilliseconds: number;
} {
  const grossMs = Math.max(0, asOf.getTime() - sessionStart.getTime());
  const { closedBreakMs, openBreakMs, totalBreakMs } = calculateBreakDurationMs(breaks, asOf);
  const netMs = Math.max(0, grossMs - totalBreakMs);

  return {
    elapsedMinutes: Math.floor(grossMs / 60_000),
    netWorkingMinutes: Math.floor(netMs / 60_000),
    completedBreakMinutes: Math.floor(closedBreakMs / 60_000),
    activeBreakMinutes: Math.floor(openBreakMs / 60_000),
    elapsedMilliseconds: grossMs,
    netWorkingMilliseconds: netMs,
    completedBreakMilliseconds: closedBreakMs,
    activeBreakMilliseconds: openBreakMs,
  };
}
