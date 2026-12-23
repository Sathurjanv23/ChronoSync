import { Module } from '@nestjs/common';
import { ClockService } from '../common/clock/clock.service';
import { AttendanceController } from './attendance.controller';
import { AttendanceReportingService } from './attendance-reporting.service';
import { AttendanceService } from './attendance.service';

@Module({
  controllers: [AttendanceController],
  providers: [AttendanceService, AttendanceReportingService, ClockService],
  exports: [AttendanceService, AttendanceReportingService, ClockService],
})
export class AttendanceModule {}
