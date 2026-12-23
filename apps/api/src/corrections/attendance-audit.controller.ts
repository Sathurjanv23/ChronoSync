import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CorrectionsService } from './corrections.service';
import { AttendanceAuditResponseDto } from './dto/correction-response.dto';

@ApiTags('Attendance Audit')
@ApiCookieAuth()
@Controller('attendance')
export class AttendanceAuditController {
  constructor(private readonly correctionsService: CorrectionsService) {}

  @Get(':id/audit')
  @ApiOperation({ summary: 'Get chronological audit trail for an attendance session' })
  @ApiResponse({ status: 200, type: AttendanceAuditResponseDto })
  @ApiForbiddenResponse({ description: 'Cross-team or unauthorized audit access forbidden' })
  @ApiNotFoundResponse({ description: 'Attendance session not found' })
  getAudit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AttendanceAuditResponseDto> {
    return this.correctionsService.getAttendanceAudit(user, id);
  }
}
