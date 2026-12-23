import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { PaymentsModule } from '../payments/payments.module';
import { ConsultantsModule } from '../consultants/consultants.module';
import { DocumentsModule } from '../documents/documents.module';

@Module({
  imports: [ConfigModule, NotificationsModule, PaymentsModule, ConsultantsModule, DocumentsModule],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}