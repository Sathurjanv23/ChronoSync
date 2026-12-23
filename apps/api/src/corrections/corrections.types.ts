import { BadRequestException, ConflictException } from '@nestjs/common';

export type CorrectionErrorCode =
  | 'CORRECTION_ALREADY_PENDING'
  | 'CORRECTION_ALREADY_REVIEWED'
  | 'STALE_CORRECTION'
  | 'INVALID_CORRECTION_INTERVAL'
  | 'CORRECTION_ATTENDANCE_CONFLICT'
  | 'CORRECTION_BREAK_CONFLICT';

export function throwCorrectionConflict(code: CorrectionErrorCode, message: string): never {
  throw new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    code,
    message,
  });
}

export function throwCorrectionBadRequest(code: CorrectionErrorCode, message: string): never {
  throw new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    code,
    message,
  });
}
