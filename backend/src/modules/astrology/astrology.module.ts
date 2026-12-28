import { Module } from '@nestjs/common';
import { EphemerisService } from './ephemeris.service';
import { ChartService } from './chart.service';
import { VedicService } from './vedic.service';
import { HoroscopeService } from './horoscope.service';
import { PredictiveService } from './predictive.service';
import { RelationalService } from './relational.service';
import { RemedialService } from './remedial.service';
import { WesternService } from './western.service';
import { ChineseService } from './chinese.service';
import { TarotService } from './tarot.service';
import { PhysiognomyService } from './physiognomy.service';
import { PalmistryService } from './palmistry.service';
import { AstrologyConfigService } from './astrology-config.service';
import { PlacesService } from './places.service';
import { AstrologyController } from './astrology.controller';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [AiModule],
  controllers: [AstrologyController],
  providers: [
    EphemerisService,
    ChartService,
    VedicService,
    HoroscopeService,
    PredictiveService,
    RelationalService,
    RemedialService,
    WesternService,
    ChineseService,
    TarotService,
    PhysiognomyService,
    PalmistryService,
    AstrologyConfigService,
    PlacesService,
  ],
  exports: [
    EphemerisService,
    ChartService,
    VedicService,
    HoroscopeService,
    PredictiveService,
    RelationalService,
    RemedialService,
    WesternService,
    ChineseService,
    TarotService,
    PhysiognomyService,
    PalmistryService,
    AstrologyConfigService,
  ],
})
export class AstrologyModule {}