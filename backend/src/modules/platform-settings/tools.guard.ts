import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { PlatformSettingsService } from './platform-settings.service';

/** The astrology tools exist only where a field uses them. Their settings are for everybody, so staff can always reach those. */
@Injectable()
export class AstrologyToolsGuard implements CanActivate {
  constructor(private readonly settings: PlatformSettingsService) {}

  canActivate(context: ExecutionContext): boolean {
    const { path } = context.switchToHttp().getRequest<Request>();
    if (/\/astrology\/config(\/|$)/.test(path) || this.settings.hasTools('astrology')) return true;
    throw new NotFoundException('This is not offered here');
  }
}
