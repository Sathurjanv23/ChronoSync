import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CorrectionStatus } from '@prisma/client';

export class CanonicalReportRowDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  employeeId!: string;

  @ApiProperty()
  employeeName!: string;

  @ApiProperty()
  teamId!: string;

  @ApiProperty()
  teamName!: string;

  @ApiProperty({ example: '2026-12-15' })
  localDate!: string;

  @ApiProperty({ example: 'Asia/Colombo' })
  timezone!: string;

  @ApiProperty()
  originalStart!: string;

  @ApiPropertyOptional({ nullable: true })
  originalEnd!: string | null;

  @ApiProperty()
  currentStart!: string;

  @ApiPropertyOptional({ nullable: true })
  currentEnd!: string | null;

  @ApiProperty()
  originalLocalStart!: string;

  @ApiPropertyOptional({ nullable: true })
  originalLocalEnd!: string | null;

  @ApiProperty()
  effectiveLocalStart!: string;

  @ApiPropertyOptional({ nullable: true })
  effectiveLocalEnd!: string | null;

  @ApiProperty()
  version!: number;

  @ApiProperty()
  breakMinutes!: number;

  @ApiPropertyOptional({ nullable: true })
  workedMinutes!: number | null;

  @ApiProperty({ enum: ['ACTIVE', 'OVERDUE', 'COMPLETED'] })
  status!: 'ACTIVE' | 'OVERDUE' | 'COMPLETED';

  @ApiProperty()
  isIncomplete!: boolean;

  @ApiProperty()
  isOverdue!: boolean;

  @ApiProperty()
  missingOriginalClockOut!: boolean;

  @ApiPropertyOptional({ nullable: true, enum: CorrectionStatus })
  correctionStatus!: CorrectionStatus | null;

  @ApiProperty()
  hasApprovedCorrection!: boolean;
}

export class DailyEmployeeTotalDto {
  @ApiProperty({ example: '2026-12-15' })
  localDate!: string;

  @ApiProperty()
  employeeId!: string;

  @ApiProperty()
  employeeName!: string;

  @ApiProperty()
  sessionCount!: number;

  @ApiProperty()
  completedCount!: number;

  @ApiProperty()
  incompleteCount!: number;

  @ApiProperty()
  breakMinutes!: number;

  @ApiPropertyOptional({ nullable: true })
  workedMinutes!: number | null;
}

export class ReportSummaryTotalsDto {
  @ApiProperty()
  totalRecords!: number;

  @ApiProperty()
  completedCount!: number;

  @ApiProperty()
  activeCount!: number;

  @ApiProperty()
  overdueCount!: number;

  @ApiProperty()
  incompleteCount!: number;

  @ApiPropertyOptional({ nullable: true })
  totalWorkedMinutes!: number | null;

  @ApiProperty()
  totalBreakMinutes!: number;

  @ApiProperty()
  pendingCorrectionCount!: number;

  @ApiProperty()
  approvedCorrectedSessionCount!: number;
}

export class TeamMemberOptionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;
}

export class TeamAttendanceReportResponseDto {
  @ApiProperty()
  teamId!: string;

  @ApiProperty()
  teamName!: string;

  @ApiProperty({ type: [TeamMemberOptionDto] })
  teamMembers!: TeamMemberOptionDto[];

  @ApiProperty({ example: 'Asia/Colombo' })
  timezone!: string;

  @ApiProperty()
  asOf!: string;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  pageSize!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty({ type: ReportSummaryTotalsDto })
  summary!: ReportSummaryTotalsDto;

  @ApiProperty({ type: [DailyEmployeeTotalDto] })
  dailyTotals!: DailyEmployeeTotalDto[];

  @ApiProperty({ type: [CanonicalReportRowDto] })
  items!: CanonicalReportRowDto[];
}
