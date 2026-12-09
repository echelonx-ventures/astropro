import { Module, Global } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../../prisma/prisma.module';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { ProvidersService } from './providers.service';
import { ProvidersController } from './providers.controller';
import { ProviderFactory } from './provider.factory';
import { AuthProviderRegistry } from './auth/auth-provider.registry';
import { EmailProviderRegistry } from './email/email-provider.registry';
import { SmsProviderRegistry } from './sms/sms-provider.registry';
import { PaymentProviderRegistry } from './payment/payment-provider.registry';
import { StorageProviderRegistry } from './storage/storage-provider.registry';
import { AiProviderRegistry } from './ai/ai-provider.registry';
import { VideoProviderRegistry } from './video/video-provider.registry';
import { MonitoringProviderRegistry } from './monitoring/monitoring-provider.registry';

@Global()
@Module({
  imports: [ConfigModule, PrismaModule, CryptoModule],
  controllers: [ProvidersController],
  providers: [
    ProvidersService,
    ProviderFactory,
    AuthProviderRegistry,
    EmailProviderRegistry,
    SmsProviderRegistry,
    PaymentProviderRegistry,
    StorageProviderRegistry,
    AiProviderRegistry,
    VideoProviderRegistry,
    MonitoringProviderRegistry,
  ],
  exports: [
    ProvidersService,
    ProviderFactory,
    AuthProviderRegistry,
    EmailProviderRegistry,
    SmsProviderRegistry,
    PaymentProviderRegistry,
    StorageProviderRegistry,
    AiProviderRegistry,
    VideoProviderRegistry,
    MonitoringProviderRegistry,
  ],
})
export class ProvidersModule {}