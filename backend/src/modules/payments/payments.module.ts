import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { PaymentProviderRegistryService } from './providers/payment-provider-registry.service';
import { PayPalProvider } from './providers/paypal.provider';
import { RazorpayProvider } from './providers/razorpay.provider';
import { StripeProvider } from './providers/stripe.provider';
import { QueueModule } from '../../queue/queue.module';

@Module({
  imports: [ConfigModule, QueueModule],
  controllers: [PaymentsController],
  providers: [PaymentsService, PaymentProviderRegistryService, StripeProvider, RazorpayProvider, PayPalProvider],
  exports: [PaymentsService],
})
export class PaymentsModule {}
