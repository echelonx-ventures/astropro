import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BackupHealth, BackupMonitorService } from './backup-monitor.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';

@ApiTags('Admin - Backups')
@ApiBearerAuth()
@Controller('admin/backup')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class BackupController {
  constructor(private monitor: BackupMonitorService) {}

  @Get('health')
  @ApiOperation({ summary: 'State of the last database backup and its test restore' })
  getHealth(): Promise<BackupHealth> {
    return this.monitor.getHealth();
  }
}
