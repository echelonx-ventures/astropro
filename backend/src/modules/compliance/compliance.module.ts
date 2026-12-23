import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ConsultantsModule } from '../consultants/consultants.module';
import { DocumentsModule } from '../documents/documents.module';
import { ComplianceController } from './compliance.controller';
import { ComplianceService } from './compliance.service';

@Module({
  imports: [AuthModule, ConsultantsModule, DocumentsModule],
  controllers: [ComplianceController],
  providers: [ComplianceService],
  exports: [ComplianceService],
})
export class ComplianceModule {}
