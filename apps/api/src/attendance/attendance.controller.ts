import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { AttendanceReportingService } from './attendance-reporting.service';
import { AttendanceService } from './attendance.service';
import { AttendanceHistoryQueryDto } from './dto/attendance-history-query.dto';
import { AttendanceReportQueryDto } from './dto/attendance-report-query.dto';
import { TeamAttendanceReportResponseDto } from './dto/attendance-report-response.dto';
import {
  ActiveAttendanceResponseDto,
  AttendanceHistoryResponseDto,
  ClockOutResponseDto,
} from './dto/attendance-response.dto';
import { EmptyBodyPipe } from './pipes/empty-body.pipe';

@ApiTags('Attendance')
@ApiCookieAuth()
@Roles(Role.EMPLOYEE)
@Controller('attendance')
export class AttendanceController {
  constructor(
    private readonly attendanceService: AttendanceService,
    private readonly reportingService: AttendanceReportingService,
  ) {}

  @Post('clock-in')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Clock in and start a new attendance session' })
  @ApiResponse({ status: 201, type: ActiveAttendanceResponseDto })
  @ApiConflictResponse({ description: 'ACTIVE_SESSION_EXISTS or ATTENDANCE_CONFLICT' })
  @ApiBadRequestResponse({ description: 'Unexpected request fields rejected' })
  @ApiUnauthorizedResponse({ description: 'Authentication required' })
  @ApiForbiddenResponse({ description: 'Employee role required' })
  clockIn(
    @CurrentUser() user: AuthenticatedUser,
    @Body(EmptyBodyPipe) _body: Record<string, never>,
  ): Promise<ActiveAttendanceResponseDto> {
    return this.attendanceService.clockIn(user.id);
  }

  @Post('break-start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start a break on the active attendance session' })
  @ApiResponse({ status: 200, type: ActiveAttendanceResponseDto })
  @ApiConflictResponse({ description: 'NO_ACTIVE_SESSION or ACTIVE_BREAK_EXISTS' })
  @ApiBadRequestResponse({ description: 'Unexpected request fields rejected' })
  breakStart(
    @CurrentUser() user: AuthenticatedUser,
    @Body(EmptyBodyPipe) _body: Record<string, never>,
  ): Promise<ActiveAttendanceResponseDto> {
    return this.attendanceService.breakStart(user.id);
  }

  @Post('break-end')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'End the active break on the current attendance session' })
  @ApiResponse({ status: 200, type: ActiveAttendanceResponseDto })
  @ApiConflictResponse({ description: 'NO_ACTIVE_SESSION or NO_ACTIVE_BREAK' })
  @ApiBadRequestResponse({ description: 'INVALID_TIME_INTERVAL or unexpected fields' })
  breakEnd(
    @CurrentUser() user: AuthenticatedUser,
    @Body(EmptyBodyPipe) _body: Record<string, never>,
  ): Promise<ActiveAttendanceResponseDto> {
    return this.attendanceService.breakEnd(user.id);
  }

  @Post('clock-out')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clock out and finalize the active attendance session' })
  @ApiResponse({ status: 200, type: ClockOutResponseDto })
  @ApiConflictResponse({ description: 'NO_ACTIVE_SESSION or BREAK_MUST_END_BEFORE_CLOCK_OUT' })
  @ApiBadRequestResponse({ description: 'INVALID_TIME_INTERVAL or unexpected fields' })
  clockOut(
    @CurrentUser() user: AuthenticatedUser,
    @Body(EmptyBodyPipe) _body: Record<string, never>,
  ): Promise<ClockOutResponseDto> {
    return this.attendanceService.clockOut(user.id);
  }

  @Get('active')
  @ApiOperation({ summary: 'Get active attendance state and provisional elapsed duration' })
  @ApiResponse({ status: 200, type: ActiveAttendanceResponseDto })
  getActive(@CurrentUser() user: AuthenticatedUser): Promise<ActiveAttendanceResponseDto> {
    return this.attendanceService.getActive(user.id);
  }

  @Get('history')
  @ApiOperation({ summary: 'Get authenticated employee attendance history' })
  @ApiResponse({ status: 200, type: AttendanceHistoryResponseDto })
  @ApiBadRequestResponse({ description: 'Invalid date range, timezone, or pagination' })
  getHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AttendanceHistoryQueryDto,
  ): Promise<AttendanceHistoryResponseDto> {
    return this.reportingService.getEmployeeHistory(user, query);
  }

  @Roles(Role.MANAGER)
  @Get('team')
  @ApiOperation({ summary: 'Get team attendance report, daily totals, and summary (manager only)' })
  @ApiResponse({ status: 200, type: TeamAttendanceReportResponseDto })
  @ApiForbiddenResponse({ description: 'Manager role and same-team scope required' })
  @ApiBadRequestResponse({ description: 'Invalid date range, timezone, or filters' })
  getTeamReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AttendanceReportQueryDto,
  ): Promise<TeamAttendanceReportResponseDto> {
    return this.reportingService.getTeamReport(user, query);
  }

  @Roles(Role.EMPLOYEE, Role.MANAGER)
  @Get('export')
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'Export scoped attendance report as CSV' })
  @ApiResponse({ status: 200, description: 'CSV file attachment' })
  @ApiForbiddenResponse({ description: 'Cross-team or unauthorized employee filter forbidden' })
  @ApiBadRequestResponse({ description: 'Invalid filters or export row limit exceeded' })
  async exportCsv(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: AttendanceReportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    const { filename, csv } = await this.reportingService.exportCsv(user, query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return csv;
  }
}
