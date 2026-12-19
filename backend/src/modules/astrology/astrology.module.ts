import { Module } from '@nestjs/common';
import { EphemerisService } from './ephemeris.service';
import { ChartService } from './chart.service';
import { VedicService } from './vedic.service';
import { HoroscopeService } from './horoscope.service';
import { PredictiveService } from './predictive.service';
import { RelationalService } from './relational.service';
import { RemedialService } from './remedial.service';
import { AstrologyController } from './astrology.controller';

@Module({
  controllers: [AstrologyController],
  providers: [EphemerisService, ChartService, VedicService, HoroscopeService, PredictiveService, RelationalService, RemedialService],
  exports: [EphemerisService, ChartService, VedicService, HoroscopeService, PredictiveService, RelationalService, RemedialService],
})
export class AstrologyModule {}