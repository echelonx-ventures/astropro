import { Controller, Get, NotFoundException, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { TenantSites } from '../../database/tenant-sites.service';

@ApiTags('tenants')
@Controller('sites')
export class SitesController {
  constructor(private readonly sites: TenantSites) {}

  /** Caddy asks this before it fetches a certificate (caddy/Caddyfile). nginx keeps everybody else out. */
  @Get('certificate')
  @Public()
  @SkipThrottle()
  @ApiOperation({ summary: 'Whether this server has a site at an address (200 or 404)' })
  async certificate(@Query('domain') domain?: string) {
    if (typeof domain === 'string' && (await this.sites.mayHaveCertificate(domain))) return { ok: true };
    throw new NotFoundException();
  }
}
