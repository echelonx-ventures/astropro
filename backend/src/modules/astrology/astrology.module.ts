import { Module } from '@nestjs/common';
import { EphemerisService } from './ephemeris.service';
import { ChartService } from './chart.service';
import { VedicService } from './vedic.service';
import { HoroscopeService } from './horoscope.service';
import { AstrologyController } from './astrology.controller';

@Module({
  controllers: [AstrologyController],
  providers: [EphemerisService, ChartService, VedicService, HoroscopeService],
  exports: [EphemerisService, ChartService, VedicService, HoroscopeService],
})
export class AstrologyModule {}