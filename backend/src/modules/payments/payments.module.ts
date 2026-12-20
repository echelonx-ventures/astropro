import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymentProviderRegistryService } from './providers/payment-provider-registry.service';
import { QueueModule } from '../../queue/queue.module';

@Module({
  imports: [ConfigModule, QueueModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, PaymentProviderRegistryService],
  exports: [PaymentsService],
})
export class PaymentsModule {}