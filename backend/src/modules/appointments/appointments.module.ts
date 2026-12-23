import { Module } from '@nestjs/common';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsService } from './appointments.service';
import { TimezoneService } from './timezone.service';
import { CalendarService } from './calendar.service';
import { MeetingService } from './meeting.service';
import { DailyProvider } from './daily.provider';
import { ConsultantsModule } from '../consultants/consultants.module';
import { PaymentsModule } from '../payments/payments.module';
import { QueueModule } from '../../queue/queue.module';

@Module({
  imports: [QueueModule, ConsultantsModule, PaymentsModule],
  controllers: [AppointmentsController],
  providers: [
    AppointmentsService,
    TimezoneService,
    CalendarService,
    MeetingService,
    DailyProvider,
  ],
  exports: [AppointmentsService, MeetingService],
})
export class AppointmentsModule {}
