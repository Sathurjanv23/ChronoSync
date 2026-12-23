import { Module } from '@nestjs/common';
import { ClockService } from '../common/clock/clock.service';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';

@Module({
  controllers: [AttendanceController],
  providers: [AttendanceService, ClockService],
  exports: [AttendanceService, ClockService],
})
export class AttendanceModule {}
