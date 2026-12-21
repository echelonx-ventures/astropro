import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as fs from 'fs/promises';
import * as path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { AppLoggerService } from '../../common/logging/logger.service';

const execFileAsync = promisify(execFile);

export interface BackupVerificationResult {
  timestamp: Date;
  backupFile: string;
  verified: boolean;
  sizeBytes: number;
  durationMs: number;
  error?: string;
  tablesCount?: number;
  restoreTestPassed?: boolean;
  restoreDurationMs?: number;
}

export interface BackupConfig {
  backupDir: string;
  retentionDays: number;
  verificationEnabled: boolean;
  restoreTestEnabled: boolean;
  restoreTestDbUrl?: string;
  alertOnFailure: boolean;
  schedule: string;
}

@Injectable()
export class BackupVerificationService implements OnModuleInit {
  private readonly logger = new Logger(BackupVerificationService.name);
  private config: BackupConfig;
  private verificationHistory: BackupVerificationResult[] = [];
  private readonly MAX_HISTORY = 100;

  constructor(
    private configService: ConfigService,
    private appLogger: AppLoggerService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.loadConfig();
    this.logger.log('Backup verification service initialized');

    // Run initial verification on startup
    if (this.config.verificationEnabled) {
      await this.verifyLatestBackup();
    }
  }

  private loadConfig(): void {
    this.config = {
      backupDir: this.configService.get<string>('BACKUP_DIR', '/backups'),
      retentionDays: this.configService.get<number>('BACKUP_RETENTION_DAYS', 30),
      // Env values are strings: "false" must disable it (a raw get<boolean> would be truthy).
      verificationEnabled: String(this.configService.get('BACKUP_VERIFICATION_ENABLED', 'true')).toLowerCase() !== 'false',
      restoreTestEnabled: String(this.configService.get('BACKUP_RESTORE_TEST_ENABLED', 'false')).toLowerCase() === 'true',
      restoreTestDbUrl: this.configService.get<string>('BACKUP_RESTORE_TEST_DB_URL'),
      alertOnFailure: this.configService.get<boolean>('BACKUP_ALERT_ON_FAILURE', true),
      schedule: this.configService.get<string>('BACKUP_VERIFICATION_SCHEDULE', '0 3 * * *'), // Daily at 3 AM
    };
  }

  /**
   * Verify the latest backup file
   */
  async verifyLatestBackup(): Promise<BackupVerificationResult | null> {
    try {
      const backupFiles = await this.getBackupFiles();
      if (backupFiles.length === 0) {
        this.logger.warn('No backup files found to verify');
        return null;
      }

      // Get the most recent backup
      const latestBackup = backupFiles[0];
      return await this.verifyBackup(latestBackup);
    } catch (error) {
      this.logger.error('Failed to verify latest backup', error);
      return null;
    }
  }

  /**
   * Verify a specific backup file
   */
  async verifyBackup(backupFile: string): Promise<BackupVerificationResult> {
    const startTime = Date.now();
    const fullPath = path.join(this.config.backupDir, backupFile);

    try {
      // Check file exists
      const stats = await fs.stat(fullPath);

      // Verify with pg_restore --list (reads TOC without restoring)
      const { stdout } = await execFileAsync('pg_restore', ['--list', fullPath], {
        timeout: 60000, // 60 second timeout
      });

      const tablesCount = stdout.split('\n').filter(line => line.includes('TABLE DATA')).length;
      const durationMs = Date.now() - startTime;

      const result: BackupVerificationResult = {
        timestamp: new Date(),
        backupFile,
        verified: true,
        sizeBytes: stats.size,
        durationMs,
        tablesCount,
      };

      // Optionally run restore test
      if (this.config.restoreTestEnabled && this.config.restoreTestDbUrl) {
        const restoreResult = await this.testRestore(fullPath);
        result.restoreTestPassed = restoreResult.success;
        result.restoreDurationMs = restoreResult.durationMs;
        if (!restoreResult.success) {
          result.error = restoreResult.error;
        }
      }

      this.addToHistory(result);
      this.logVerificationResult(result);

      return result;
    } catch (error) {
      const durationMs = Date.now() - startTime;
      const result: BackupVerificationResult = {
        timestamp: new Date(),
        backupFile,
        verified: false,
        sizeBytes: 0,
        durationMs,
        error: error instanceof Error ? error.message : 'Unknown error',
      };

      this.addToHistory(result);
      this.logVerificationResult(result);

      if (this.config.alertOnFailure) {
        await this.alertOnFailure(result);
      }

      return result;
    }
  }

  /**
   * Test restore to a separate database
   */
  private async testRestore(backupFile: string): Promise<{ success: boolean; durationMs: number; error?: string }> {
    if (!this.config.restoreTestDbUrl) {
      return { success: false, durationMs: 0, error: 'No restore test database URL configured' };
    }

    const startTime = Date.now();

    try {
      // Create a temporary database name for restore test
      const testDbName = `restore_test_${Date.now()}`;
      const restoreUrl = this.config.restoreTestDbUrl.replace(/\/([^\/]+)$/, `/${testDbName}`);

      // Create test database
      await execFileAsync('psql', ['-c', `CREATE DATABASE ${testDbName};`, restoreUrl], {
        timeout: 30000,
      });

      // Restore backup
      await execFileAsync('pg_restore', ['-d', restoreUrl, backupFile], {
        timeout: 120000, // 2 minute timeout for restore
      });

      // Verify restore by checking table count
      const { stdout } = await execFileAsync('psql', [
        '-t', '-c', `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';`,
        restoreUrl,
      ], { timeout: 10000 });

      const tableCount = parseInt(stdout.trim(), 10);

      // Clean up test database
      await execFileAsync('psql', ['-c', `DROP DATABASE ${testDbName};`, restoreUrl], {
        timeout: 10000,
      });

      const durationMs = Date.now() - startTime;

      this.logger.log(`Restore test passed: ${tableCount} tables restored in ${durationMs}ms`);
      return { success: true, durationMs };
    } catch (error) {
      const durationMs = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error('Restore test failed', error);
      return { success: false, durationMs, error: errorMessage };
    }
  }

  /**
   * Get list of backup files sorted by modification time (newest first)
   */
  private async getBackupFiles(): Promise<string[]> {
    try {
      const files = await fs.readdir(this.config.backupDir);
      const backupFiles = files
        .filter(f => f.startsWith('db_') && f.endsWith('.dump'))
        .map(f => ({
          name: f,
          path: path.join(this.config.backupDir, f),
        }));

      // Get stats for sorting
      const filesWithStats = await Promise.all(
        backupFiles.map(async f => ({
          ...f,
          stats: await fs.stat(f.path).catch(() => null),
        }))
      );

      return filesWithStats
        .filter(f => f.stats !== null)
        .sort((a, b) => b.stats!.mtime.getTime() - a.stats!.mtime.getTime())
        .map(f => f.name);
    } catch (error) {
      this.logger.error('Failed to list backup files', error);
      return [];
    }
  }

  /**
   * Clean up old backups beyond retention period
   */
  async cleanupOldBackups(): Promise<number> {
    try {
      const files = await this.getBackupFiles();
      let deletedCount = 0;
      const cutoffTime = Date.now() - this.config.retentionDays * 24 * 60 * 60 * 1000;

      for (const file of files) {
        const fullPath = path.join(this.config.backupDir, file);
        const stats = await fs.stat(fullPath);

        if (stats.mtime.getTime() < cutoffTime) {
          await fs.unlink(fullPath);
          deletedCount++;
          this.logger.log(`Deleted old backup: ${file}`);
        }
      }

      if (deletedCount > 0) {
        this.logger.log(`Cleanup complete: ${deletedCount} old backups removed`);
      }

      return deletedCount;
    } catch (error) {
      this.logger.error('Failed to cleanup old backups', error);
      return 0;
    }
  }

  /**
   * Get verification history
   */
  getHistory(limit = 50): BackupVerificationResult[] {
    return this.verificationHistory.slice(-limit);
  }

  /**
   * Get latest verification result
   */
  getLatestResult(): BackupVerificationResult | null {
    return this.verificationHistory.length > 0
      ? this.verificationHistory[this.verificationHistory.length - 1]
      : null;
  }

  /**
   * Get verification statistics
   */
  getStats(): {
    totalVerifications: number;
    successfulVerifications: number;
    failedVerifications: number;
    successRate: number;
    avgDurationMs: number;
    lastVerification: BackupVerificationResult | null;
  } {
    const total = this.verificationHistory.length;
    const successful = this.verificationHistory.filter(r => r.verified).length;
    const failed = total - successful;
    const successRate = total > 0 ? (successful / total) * 100 : 0;
    const avgDuration = total > 0
      ? this.verificationHistory.reduce((sum, r) => sum + r.durationMs, 0) / total
      : 0;

    return {
      totalVerifications: total,
      successfulVerifications: successful,
      failedVerifications: failed,
      successRate: Math.round(successRate * 100) / 100,
      avgDurationMs: Math.round(avgDuration),
      lastVerification: this.getLatestResult(),
    };
  }

  /**
   * Scheduled verification (runs daily at 3 AM by default)
   */
  @Cron('0 3 * * *')
  async scheduledVerification(): Promise<void> {
    if (!this.config.verificationEnabled) {
      this.logger.debug('Scheduled backup verification disabled');
      return;
    }

    this.logger.log('Running scheduled backup verification');

    await this.verifyLatestBackup();
    await this.cleanupOldBackups();
  }

  /**
   * Manually trigger verification
   */
  async triggerVerification(): Promise<BackupVerificationResult | null> {
    this.logger.log('Manual backup verification triggered');
    return this.verifyLatestBackup();
  }

  /**
   * Add result to history
   */
  private addToHistory(result: BackupVerificationResult): void {
    this.verificationHistory.push(result);

    // Trim history
    if (this.verificationHistory.length > this.MAX_HISTORY) {
      this.verificationHistory = this.verificationHistory.slice(-this.MAX_HISTORY);
    }
  }

  /**
   * Log verification result
   */
  private logVerificationResult(result: BackupVerificationResult): void {
    const logContext = {
      backupFile: result.backupFile,
      verified: result.verified,
      durationMs: result.durationMs,
      sizeBytes: result.sizeBytes,
      tablesCount: result.tablesCount,
      restoreTestPassed: result.restoreTestPassed,
      restoreDurationMs: result.restoreDurationMs,
    };

    if (result.verified) {
      this.appLogger.log(`Backup verified: ${result.backupFile} (${result.tablesCount} tables, ${result.durationMs}ms)`, logContext);
    } else {
      this.appLogger.error(`Backup verification failed: ${result.backupFile} - ${result.error}`, undefined, logContext);
    }
  }

  /**
   * Alert on verification failure
   */
  private async alertOnFailure(result: BackupVerificationResult): Promise<void> {
    this.appLogger.logSecurity({
      type: 'suspicious_activity',
      details: {
        event: 'backup_verification_failed',
        backupFile: result.backupFile,
        error: result.error,
        timestamp: result.timestamp.toISOString(),
      },
      severity: 'high',
    });

    // In production, integrate with alerting system (PagerDuty, Slack, email, etc.)
    this.logger.error(`ALERT: Backup verification failed for ${result.backupFile}: ${result.error}`);
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    lastVerification: BackupVerificationResult | null;
    stats: ReturnType<BackupVerificationService['getStats']>;
  }> {
    const stats = this.getStats();
    const lastVerification = this.getLatestResult();

    let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';

    if (!lastVerification) {
      status = 'degraded';
    } else if (!lastVerification.verified) {
      status = 'unhealthy';
    } else if (lastVerification.restoreTestPassed === false) {
      status = 'degraded';
    }

    return { status, lastVerification, stats };
  }
}