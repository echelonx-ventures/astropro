import { Module, Global } from '@nestjs/common';
import { PlatformSettingsService } from './platform-settings.service';
import { DatabaseModule } from '../../database/database.module';

/**
 * Global module exposing PlatformSettingsService so any feature module can
 * read platform settings without hard-coding tunables.
 */
@Global()
@Module({
  imports: [DatabaseModule],
  providers: [PlatformSettingsService],
  exports: [PlatformSettingsService],
})
export class PlatformSettingsModule {}