import { Module, Global } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { QueueService } from './queue.service';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const redisTls = configService.get<string>('REDIS_TLS');
        const tlsConfig = redisTls === 'true' ? {} : undefined;

        return {
          connection: {
            host: configService.get<string>('REDIS_HOST') || 'localhost',
            port: parseInt(configService.get<string>('REDIS_PORT') || '6379', 10),
            password: configService.get<string>('REDIS_PASSWORD') || undefined,
            tls: tlsConfig,
          },
          defaultJobOptions: {
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 5000,
            },
            removeOnComplete: 100,
            removeOnFail: 50,
          },
        };
      },
    }),
    BullModule.registerQueue(
      { name: 'appointment-reminders' },
      { name: 'payment-retry' },
      { name: 'notifications' },
      { name: 'document-processing' },
      { name: 'analytics' },
      { name: 'search-indexing' },
    ),
  ],
  providers: [
    QueueService,
    // Processors moved to individual modules to avoid circular dependencies
  ],
  exports: [QueueService],
})
export class QueueModule {}