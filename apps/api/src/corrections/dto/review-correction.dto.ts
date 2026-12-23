import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ApproveCorrectionDto {
  @ApiPropertyOptional({
    example: 'Verified with deployment handoff log.',
    maxLength: 500,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  reviewNote?: string;
}

export class RejectCorrectionDto {
  @ApiProperty({
    example: 'No overtime pre-approval on file.',
    minLength: 3,
    maxLength: 500,
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reviewNote!: string;
}
