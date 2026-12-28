import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AiAllowance } from './ai-allowance.service';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { AiProviderService } from './ai-provider.service';

@Module({
  imports: [ConfigModule],
  controllers: [AiController],
  providers: [AiAllowance, AiService, AiProviderService],
  exports: [AiService, AiProviderService],
})
export class AiModule {}