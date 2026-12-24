import { Global, Module } from '@nestjs/common';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { PlatformSettingsService } from './platform-settings.service';
import { ConsentsService } from './consents.service';
import { ServiceCheck } from './service-check';
import { SettingsController } from './settings.controller';

@Global()
@Module({
  imports: [CryptoModule],
  controllers: [SettingsController],
  providers: [PlatformSettingsService, ServiceCheck, ConsentsService],
  exports: [PlatformSettingsService, ServiceCheck, ConsentsService],
})
export class PlatformSettingsModule {}
