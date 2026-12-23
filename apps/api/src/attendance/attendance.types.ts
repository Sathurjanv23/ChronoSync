import { BadRequestException, ConflictException } from '@nestjs/common';

export type AttendanceState = 'IDLE' | 'WORKING' | 'ON_BREAK';
export type AttendanceHistoryStatus = 'ACTIVE' | 'OVERDUE' | 'COMPLETED';

export type AttendanceErrorCode =
  | 'ACTIVE_SESSION_EXISTS'
  | 'NO_ACTIVE_SESSION'
  | 'ACTIVE_BREAK_EXISTS'
  | 'NO_ACTIVE_BREAK'
  | 'BREAK_MUST_END_BEFORE_CLOCK_OUT'
  | 'INVALID_TIME_INTERVAL'
  | 'ATTENDANCE_CONFLICT';

export function throwAttendanceConflict(code: AttendanceErrorCode, message: string): never {
  throw new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    code,
    message,
  });
}

export function throwAttendanceBadRequest(code: AttendanceErrorCode, message: string): never {
  throw new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    code,
    message,
  });
}
