import { MAIN_TENANT_ID, runInTenant } from '../../database/tenant-scope';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { UserRole } from '@prisma/client';
import { readFile } from 'fs/promises';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

/** Written by scripts/backup.sh after every attempt. Times are Unix seconds. */
interface BackupStatusFile {
  ok: boolean;
  finishedAt: number;
  lastSuccessAt: number;
  intervalSeconds: number;
  failedStep: string;
  file: string;
  sizeBytes: number;
  tables: number;
  offsite: 'off' | 'ok' | 'failed';
}

export interface BackupHealth {
  status: 'healthy' | 'unhealthy' | 'not_configured';
  problem?: string;
  lastSuccessAt?: string;
  lastAttemptAt?: string;
  lastBackup?: { file: string; sizeBytes: number; tables: number };
  /** False when backups exist only on the server they protect. */
  offsiteCopy?: boolean;
}

const GRACE_SECONDS = 2 * 60 * 60;
const REPEAT_ALERT_MS = 24 * 60 * 60 * 1000;

const STEP_PROBLEMS: Record<string, string> = {
  dump: 'The database could not be exported.',
  'restore-test': 'The backup was made, but it could not be restored in the test.',
  documents: 'The uploaded documents could not be archived.',
  offsite: 'The off-site copy could not be uploaded.',
};

/**
 * Watches the db-backup container, which makes the backups and test-restores
 * each one. This process only reads the result, and tells the super admins
 * when a backup failed or stopped happening.
 */
@Injectable()
export class BackupMonitorService {
  private readonly logger = new Logger(BackupMonitorService.name);
  private readonly startedAt = Date.now();
  private lastAlert?: { problem: string; at: number };

  constructor(
    private config: ConfigService,
    private prisma: PrismaService,
    private notifications: NotificationsService,
  ) {}

  async getHealth(): Promise<BackupHealth> {
    const path = this.config.get<string>('BACKUP_STATUS_FILE');
    if (!path) return { status: 'not_configured' };

    let file: BackupStatusFile;
    try {
      file = JSON.parse(await readFile(path, 'utf8'));
    } catch {
      return { status: 'unhealthy', problem: 'No backup has been made yet.' };
    }

    const problem = this.findProblem(file);
    return {
      status: problem ? 'unhealthy' : 'healthy',
      ...(problem && { problem }),
      ...(file.lastSuccessAt > 0 && { lastSuccessAt: new Date(file.lastSuccessAt * 1000).toISOString() }),
      lastAttemptAt: new Date(file.finishedAt * 1000).toISOString(),
      ...(file.ok && { lastBackup: { file: file.file, sizeBytes: file.sizeBytes, tables: file.tables } }),
      offsiteCopy: file.offsite === 'ok',
    };
  }

  @Cron('0 15 * * * *')
  async checkBackups(): Promise<void> {
    if (String(this.config.get('BACKUP_MONITOR_ENABLED', 'true')).toLowerCase() === 'false') return;

    const health = await this.getHealth();
    if (health.status !== 'unhealthy') {
      this.lastAlert = undefined;
      return;
    }
    // A new server needs time to make its first backup.
    if (!health.lastAttemptAt && Date.now() - this.startedAt < GRACE_SECONDS * 1000) return;

    const problem = health.problem!;
    this.logger.error(`Backup problem: ${problem} Last complete backup: ${health.lastSuccessAt ?? 'none'}`);
    if (this.lastAlert?.problem === problem && Date.now() - this.lastAlert.at < REPEAT_ALERT_MS) return;

    try {
      await runInTenant({ tenantId: MAIN_TENANT_ID }, () => this.alertAdmins(problem, health.lastSuccessAt));
      this.lastAlert = { problem, at: Date.now() };
    } catch (err) {
      this.logger.error(`Could not send the backup alert: ${(err as Error).message}`);
    }
  }

  private findProblem(file: BackupStatusFile): string | undefined {
    if (!file.ok) return STEP_PROBLEMS[file.failedStep] ?? 'The last backup failed.';
    const age = Date.now() / 1000 - file.lastSuccessAt;
    if (age > file.intervalSeconds + GRACE_SECONDS) return 'Backups have stopped: the last one is overdue.';
    return undefined;
  }

  private async alertAdmins(problem: string, lastSuccessAt?: string): Promise<void> {
    const admins = await this.prisma.user.findMany({
      where: { role: UserRole.SUPER_ADMIN, status: 'ACTIVE', deletedAt: null },
      select: { id: true },
    });
    const body =
      `${problem} Last complete backup: ${lastSuccessAt ?? 'none'}. ` +
      'Check the db-backup container logs on the server.';
    for (const admin of admins) {
      await this.notifications.queueNotification(
        admin.id, 'BACKUP_FAILED', 'Database backup problem', body, {}, ['in_app', 'email'], 'high',
      );
    }
  }
}
