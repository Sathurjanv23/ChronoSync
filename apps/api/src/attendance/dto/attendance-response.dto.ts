import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CorrectionStatus } from '@prisma/client';

export class ActiveBreakDto {
  @ApiProperty({ example: '8a1c3f90-1234-4a5b-9c0d-111122223333' })
  id!: string;

  @ApiProperty({ example: '2026-12-23T06:30:00.000Z' })
  start!: string;
}

export class ActiveAttendanceResponseDto {
  @ApiProperty({ enum: ['IDLE', 'WORKING', 'ON_BREAK'], example: 'WORKING' })
  state!: 'IDLE' | 'WORKING' | 'ON_BREAK';

  @ApiPropertyOptional({ nullable: true, example: '12345678-1234-4a5b-9c0d-111122223333' })
  sessionId!: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-23T03:30:00.000Z' })
  originalStart!: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-23T03:30:00.000Z' })
  currentStart!: string | null;

  @ApiPropertyOptional({ nullable: true, type: ActiveBreakDto })
  activeBreak!: ActiveBreakDto | null;

  @ApiProperty({ example: 30 })
  completedBreakMinutes!: number;

  @ApiProperty({ example: 1800000 })
  completedBreakMilliseconds!: number;

  @ApiProperty({ example: '2026-12-23T07:30:00.000Z' })
  asOf!: string;

  @ApiProperty({ example: 240 })
  provisionalElapsedMinutes!: number;

  @ApiProperty({ example: 14400000 })
  provisionalElapsedMilliseconds!: number;

  @ApiProperty({ example: 210 })
  provisionalNetMinutes!: number;

  @ApiProperty({ example: 12600000 })
  provisionalNetMilliseconds!: number;

  @ApiProperty({ example: false })
  missingClockOutWarning!: boolean;
}

export class ClockOutResponseDto {
  @ApiProperty({ example: '12345678-1234-4a5b-9c0d-111122223333' })
  sessionId!: string;

  @ApiProperty({ example: '2026-12-23T03:30:00.000Z' })
  originalStart!: string;

  @ApiProperty({ example: '2026-12-23T11:30:00.000Z' })
  originalEnd!: string;

  @ApiProperty({ example: '2026-12-23T03:30:00.000Z' })
  currentStart!: string;

  @ApiProperty({ example: '2026-12-23T11:30:00.000Z' })
  currentEnd!: string;

  @ApiProperty({ example: 1 })
  version!: number;

  @ApiProperty({ example: 30 })
  breakMinutes!: number;

  @ApiProperty({ example: 450 })
  workedMinutes!: number;

  @ApiProperty({ enum: ['IDLE'], example: 'IDLE' })
  state!: 'IDLE';
}

export class AttendanceHistoryItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty({ example: '2026-12-15' })
  localDate!: string;

  @ApiProperty({ enum: ['ACTIVE', 'OVERDUE', 'COMPLETED'] })
  status!: 'ACTIVE' | 'OVERDUE' | 'COMPLETED';

  @ApiProperty()
  originalStart!: string;

  @ApiPropertyOptional({ nullable: true })
  originalEnd!: string | null;

  @ApiProperty()
  currentStart!: string;

  @ApiPropertyOptional({ nullable: true })
  currentEnd!: string | null;

  @ApiProperty()
  version!: number;

  @ApiProperty()
  breakMinutes!: number;

  @ApiPropertyOptional({ nullable: true })
  workedMinutes!: number | null;

  @ApiPropertyOptional({ nullable: true, enum: CorrectionStatus })
  correctionStatus!: CorrectionStatus | null;
}

export class AttendanceHistoryResponseDto {
  @ApiProperty({ example: 'Asia/Colombo' })
  timezone!: string;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  pageSize!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty({ type: [AttendanceHistoryItemDto] })
  items!: AttendanceHistoryItemDto[];
}
