import { Module, Global } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { QueueService } from './queue.service';
import { bullConnectionFromEnv } from './redis-connection';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        return {
          connection: bullConnectionFromEnv((key) => configService.get<string>(key)),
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
    // Job processors live in QueueProcessorsModule (they depend on domain
    // modules, which themselves import this module).
  ],
  exports: [QueueService],
})
export class QueueModule {}