import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';

export class AttendanceReportQueryDto {
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Inclusive local start date (YYYY-MM-DD)',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from must be formatted as YYYY-MM-DD' })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Inclusive local end date (YYYY-MM-DD)',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to must be formatted as YYYY-MM-DD' })
  to?: string;

  @ApiPropertyOptional({
    example: 'Asia/Colombo',
    description: 'IANA timezone identifier (default Asia/Colombo)',
  })
  @IsOptional()
  @IsString()
  timezone?: string;

  @ApiPropertyOptional({
    enum: ['ALL', 'ACTIVE', 'OVERDUE', 'COMPLETED'],
    default: 'ALL',
  })
  @IsOptional()
  @IsIn(['ALL', 'ACTIVE', 'OVERDUE', 'COMPLETED'])
  status?: 'ALL' | 'ACTIVE' | 'OVERDUE' | 'COMPLETED';

  @ApiPropertyOptional({
    enum: ['ALL', 'NONE', 'PENDING', 'APPROVED', 'REJECTED'],
    default: 'ALL',
  })
  @IsOptional()
  @IsIn(['ALL', 'NONE', 'PENDING', 'APPROVED', 'REJECTED'])
  correctionStatus?: 'ALL' | 'NONE' | 'PENDING' | 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({
    description: 'Optional employee UUID filter (authorized team members only for managers)',
  })
  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}
