import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CorrectionStatus, Role } from '@prisma/client';

export class CorrectionEmployeeSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  teamId!: string;

  @ApiProperty()
  teamName!: string;
}

export class CorrectionReviewerSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;
}

export class CorrectionItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  sessionId!: string;

  @ApiProperty({ type: CorrectionEmployeeSummaryDto })
  employee!: CorrectionEmployeeSummaryDto;

  @ApiProperty()
  originalStart!: string;

  @ApiPropertyOptional({ nullable: true })
  originalEnd!: string | null;

  @ApiProperty()
  beforeStart!: string;

  @ApiPropertyOptional({ nullable: true })
  beforeEnd!: string | null;

  @ApiProperty()
  proposedStart!: string;

  @ApiProperty()
  proposedEnd!: string;

  @ApiPropertyOptional({ nullable: true })
  originalMinutes!: number | null;

  @ApiPropertyOptional({ nullable: true })
  beforeMinutes!: number | null;

  @ApiProperty()
  proposedMinutes!: number;

  @ApiPropertyOptional({ nullable: true })
  adjustmentMinutes!: number | null;

  @ApiProperty()
  reason!: string;

  @ApiProperty({ enum: CorrectionStatus })
  status!: CorrectionStatus;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  baseVersion!: number;

  @ApiProperty()
  currentVersion!: number;

  @ApiProperty()
  isStale!: boolean;

  @ApiPropertyOptional({ nullable: true, type: CorrectionReviewerSummaryDto })
  reviewer!: CorrectionReviewerSummaryDto | null;

  @ApiPropertyOptional({ nullable: true })
  reviewNote!: string | null;

  @ApiPropertyOptional({ nullable: true })
  reviewedAt!: string | null;
}

export class CorrectionListResponseDto {
  @ApiProperty()
  page!: number;

  @ApiProperty()
  pageSize!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty({ type: [CorrectionItemDto] })
  items!: CorrectionItemDto[];
}

export class AuditActorDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty({ enum: Role })
  role!: Role;
}

export class AuditEventItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  action!: string;

  @ApiProperty()
  createdAt!: string;

  @ApiProperty()
  sessionId!: string;

  @ApiPropertyOptional({ nullable: true })
  correctionId!: string | null;

  @ApiProperty({ type: AuditActorDto })
  actor!: AuditActorDto;

  @ApiPropertyOptional({ nullable: true })
  before!: unknown;

  @ApiPropertyOptional({ nullable: true })
  after!: unknown;
}

export class AttendanceAuditResponseDto {
  @ApiProperty()
  sessionId!: string;

  @ApiProperty({ type: [AuditEventItemDto] })
  events!: AuditEventItemDto[];
}
