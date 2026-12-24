import type { ConfigService } from '@nestjs/config';
import { currentScope } from './tenant-scope';

/** The address of the current tenant's site, without a slash at the end. */
export const siteUrl = (config: ConfigService) =>
  currentScope().siteUrl ?? (config.get<string>('app.frontendUrl') || 'http://localhost:3000');
