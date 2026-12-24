import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from './common/decorators/public.decorator';
import { PrismaService } from './database/prisma.service';
import { RedisService } from './redis/redis.service';
import { VirusScannerService } from './modules/documents/virus-scanner.service';

@Controller('health')
export class HealthController {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
    private scanner: VirusScannerService,
  ) {}

  @Public()
  @Get()
  async healthCheck() {
    const checks: Record<string, { status: string; latency?: number }> = {
      api: { status: 'ok' },
    };

    // Database check
    try {
      const start = Date.now();
      await this.prisma.platform.$queryRaw`SELECT 1`;
      checks.database = { status: 'ok', latency: Date.now() - start };
    } catch {
      checks.database = { status: 'error' };
    }

    // Redis check
    try {
      const start = Date.now();
      await this.redis.ping();
      checks.redis = { status: 'ok', latency: Date.now() - start };
    } catch {
      checks.redis = { status: 'error' };
    }

    // Not part of readiness: without it only uploads stop.
    if (this.scanner.isConfigured) checks.antivirus = { status: await this.scanner.status() };

    const isHealthy = Object.values(checks).every(c => c.status === 'ok');

    return {
      status: isHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      checks,
    };
  }

  /**
   * Readiness probe used by the Docker/compose healthchecks and load
   * balancers. Must answer with a non-2xx status when a dependency is down,
   * otherwise `wget`/probes treat a broken instance as healthy.
   */
  @Public()
  @Get('ready')
  async readinessCheck() {
    try {
      await this.prisma.platform.$queryRaw`SELECT 1`;
      await this.redis.ping();
      return { status: 'ready' };
    } catch {
      throw new ServiceUnavailableException({ status: 'not_ready' });
    }
  }
}
