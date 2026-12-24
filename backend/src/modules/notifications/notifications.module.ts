import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { MessageWriter } from '../messages/message-writer.service';
import { QueueModule } from '../../queue/queue.module';

@Module({
  imports: [ConfigModule, QueueModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, MessageWriter],
  exports: [NotificationsService, MessageWriter],
})
export class NotificationsModule {}