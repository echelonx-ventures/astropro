import { Global, Module } from '@nestjs/common';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { PlatformSettingsService } from './platform-settings.service';
import { ServiceCheck } from './service-check';
import { SettingsController } from './settings.controller';

@Global()
@Module({
  imports: [CryptoModule],
  controllers: [SettingsController],
  providers: [PlatformSettingsService, ServiceCheck],
  exports: [PlatformSettingsService, ServiceCheck],
})
export class PlatformSettingsModule {}
