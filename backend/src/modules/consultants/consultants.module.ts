import { Module } from '@nestjs/common';
import { ConsultantsController } from './consultants.controller';
import { ConsultantsService } from './consultants.service';
import { AvailabilityService } from './availability/availability.service';
import { TimeSlotService } from './availability/time-slot.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { DocumentsModule } from '../documents/documents.module';
import { EarningsService } from './earnings.service';
import { KycService } from './kyc.service';

@Module({
  imports: [NotificationsModule, DocumentsModule],
  controllers: [ConsultantsController],
  providers: [ConsultantsService, EarningsService, KycService, AvailabilityService, TimeSlotService],
  exports: [ConsultantsService, EarningsService, AvailabilityService],
})
export class ConsultantsModule {}
