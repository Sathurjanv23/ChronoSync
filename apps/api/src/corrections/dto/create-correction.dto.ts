import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

const ISO_WITH_OFFSET_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

export class CreateCorrectionDto {
  @ApiProperty({ example: '12345678-1234-4a5b-9c0d-111122223333' })
  @IsUUID()
  sessionId!: string;

  @ApiPropertyOptional({
    example: '2026-12-15T09:00:00.000+05:30',
    description: 'Proposed effective start timestamp (ISO 8601 with explicit UTC Z or offset)',
  })
  @IsOptional()
  @IsString()
  @Matches(ISO_WITH_OFFSET_REGEX, {
    message: 'proposedStart must be an ISO 8601 timestamp with an explicit Z or ±HH:MM offset',
  })
  proposedStart?: string;

  @ApiPropertyOptional({
    example: '2026-12-15T17:30:00.000+05:30',
    description: 'Proposed effective end timestamp (ISO 8601 with explicit UTC Z or offset)',
  })
  @IsOptional()
  @IsString()
  @Matches(ISO_WITH_OFFSET_REGEX, {
    message: 'proposedEnd must be an ISO 8601 timestamp with an explicit Z or ±HH:MM offset',
  })
  proposedEnd?: string;

  @ApiProperty({
    example: 'Stayed 30 minutes extra to finish deployment handoff.',
    minLength: 3,
    maxLength: 500,
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
