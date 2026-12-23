import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { BackupMonitorService } from './backup-monitor.service';
import { BackupController } from './backup.controller';

@Module({
  imports: [NotificationsModule],
  controllers: [BackupController],
  providers: [BackupMonitorService],
})
export class BackupModule {}
