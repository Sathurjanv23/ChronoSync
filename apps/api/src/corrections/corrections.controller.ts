import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CorrectionsService } from './corrections.service';
import { CorrectionItemDto, CorrectionListResponseDto } from './dto/correction-response.dto';
import { CreateCorrectionDto } from './dto/create-correction.dto';
import { ListCorrectionsQueryDto } from './dto/list-corrections-query.dto';
import { ApproveCorrectionDto, RejectCorrectionDto } from './dto/review-correction.dto';

@ApiTags('Corrections')
@ApiCookieAuth()
@Controller('corrections')
export class CorrectionsController {
  constructor(private readonly correctionsService: CorrectionsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Submit an attendance correction request for own session' })
  @ApiResponse({ status: 201, type: CorrectionItemDto })
  @ApiBadRequestResponse({ description: 'INVALID_CORRECTION_INTERVAL or validation error' })
  @ApiConflictResponse({
    description:
      'CORRECTION_ALREADY_PENDING, CORRECTION_ATTENDANCE_CONFLICT, or CORRECTION_BREAK_CONFLICT',
  })
  @ApiForbiddenResponse({ description: 'Cannot request correction for another employee session' })
  @ApiUnauthorizedResponse({ description: 'Authentication required' })
  createCorrection(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCorrectionDto,
  ): Promise<CorrectionItemDto> {
    return this.correctionsService.createCorrection(user, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List own corrections (employee) or team corrections (manager)' })
  @ApiResponse({ status: 200, type: CorrectionListResponseDto })
  listCorrections(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCorrectionsQueryDto,
  ): Promise<CorrectionListResponseDto> {
    return this.correctionsService.listCorrections(user, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single scoped correction request by ID' })
  @ApiResponse({ status: 200, type: CorrectionItemDto })
  @ApiForbiddenResponse({ description: 'Cross-team or unauthorized access forbidden' })
  @ApiNotFoundResponse({ description: 'Correction request not found' })
  getCorrectionById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CorrectionItemDto> {
    return this.correctionsService.getCorrectionById(user, id);
  }

  @Roles(Role.MANAGER)
  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Approve a pending team correction request (manager only)' })
  @ApiResponse({ status: 200, type: CorrectionItemDto })
  @ApiConflictResponse({
    description:
      'CORRECTION_ALREADY_REVIEWED, STALE_CORRECTION, CORRECTION_ATTENDANCE_CONFLICT, or CORRECTION_BREAK_CONFLICT',
  })
  @ApiForbiddenResponse({ description: 'Manager role, same team, and non-self-review required' })
  approveCorrection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveCorrectionDto,
  ): Promise<CorrectionItemDto> {
    return this.correctionsService.approveCorrection(user, id, dto);
  }

  @Roles(Role.MANAGER)
  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a pending team correction request (manager only)' })
  @ApiResponse({ status: 200, type: CorrectionItemDto })
  @ApiConflictResponse({ description: 'CORRECTION_ALREADY_REVIEWED' })
  @ApiBadRequestResponse({ description: 'Rejection reason is required' })
  @ApiForbiddenResponse({ description: 'Manager role, same team, and non-self-review required' })
  rejectCorrection(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectCorrectionDto,
  ): Promise<CorrectionItemDto> {
    return this.correctionsService.rejectCorrection(user, id, dto);
  }
}
