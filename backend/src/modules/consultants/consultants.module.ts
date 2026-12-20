import { Module } from '@nestjs/common';
import { ConsultantsController } from './consultants.controller';
import { ConsultantsService } from './consultants.service';
import { AvailabilityService } from './availability/availability.service';
import { TimeSlotService } from './availability/time-slot.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  controllers: [ConsultantsController],
  providers: [ConsultantsService, AvailabilityService, TimeSlotService],
  exports: [ConsultantsService, AvailabilityService],
})
export class ConsultantsModule {}
