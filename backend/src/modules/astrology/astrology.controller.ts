import { Controller, Post, Body, Get, Query } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { ChartService, NatalChartInput } from './chart.service';
import { VedicService } from './vedic.service';
import { HoroscopeService } from './horoscope.service';

@Controller('astrology')
export class AstrologyController {
  constructor(
    private readonly chartService: ChartService,
    private readonly vedicService: VedicService,
    private readonly horoscopeService: HoroscopeService,
  ) {}

  @Public()
  @Post('natal-chart')
  computeNatalChart(@Body() input: NatalChartInput) {
    return this.chartService.computeBirthChart(input);
  }

  @Public()
  @Post('panchang')
  getPanchang(
    @Body() body: { year: number; month: number; day: number; latitude?: number; longitude?: number },
  ) {
    const geo = { latitude: body.latitude ?? 20.5937, longitude: body.longitude ?? 78.9629 };
    return this.vedicService.getPanchang(body.year, body.month, body.day, geo);
  }

  @Public()
  @Post('mangal-dosha')
  checkMangalDosha(@Body() input: NatalChartInput) {
    return this.vedicService.checkMangalDosha(input);
  }

  @Public()
  @Post('compatibility')
  computeCompatibility(
    @Body() body: { groom: NatalChartInput; bride: NatalChartInput },
  ) {
    return this.vedicService.computeCompatibility(body.groom, body.bride);
  }

  @Post('muhurta')
  findMuhurta(
    @Body() body: { purpose: string; year: number; month: number; day: number; latitude?: number; longitude?: number },
  ) {
    const geo = { latitude: body.latitude ?? 20.5937, longitude: body.longitude ?? 78.9629 };
    return this.vedicService.findMuhurta(body.purpose, body.year, body.month, body.day, geo);
  }

  @Public()
  @Post('daily-horoscope')
  getDailyHoroscope(@Body() input: NatalChartInput) {
    return this.horoscopeService.getDailyHoroscope(input);
  }

  @Public()
  @Post('weekly-horoscope')
  getWeeklyHoroscope(@Body() input: NatalChartInput) {
    return this.horoscopeService.getWeeklyHoroscope(input);
  }

  @Public()
  @Post('monthly-horoscope')
  getMonthlyHoroscope(@Body() input: NatalChartInput) {
    return this.horoscopeService.getMonthlyHoroscope(input);
  }

  @Public()
  @Get('health')
  health() {
    return { status: 'ok', module: 'astrology' };
  }

  @Public()
  @Post('yogas')
  computeYogas(@Body() input: NatalChartInput) {
    const chart = this.chartService.computeBirthChart(input);
    return { yogas: chart.yogas, summary: this.getYogaSummary(chart.yogas) };
  }

  @Public()
  @Post('antardasha')
  getAntardasha(@Body() input: NatalChartInput) {
    const chart = this.chartService.computeBirthChart(input);
    return {
      current: {
        mahadasha: chart.vimshottariDasha.currentMahadasha,
        antardasha: chart.vimshottariDasha.currentAntardasha,
        startDate: chart.vimshottariDasha.currentPeriodStart,
        endDate: chart.vimshottariDasha.currentPeriodEnd,
      },
      upcoming: chart.vimshottariDasha.periods
        .filter(p => p.startDate > new Date())
        .slice(0, 5),
    };
  }

  private getYogaSummary(yogas: any[]): {
    total: number;
    byType: Record<string, number>;
    strongest: { name: string; strength: number; planets: string[] } | null;
  } {
    const byType: Record<string, number> = {};
    let strongest: { name: string; strength: number; planets: string[] } | null = null;
    
    for (const yoga of yogas) {
      byType[yoga.type] = (byType[yoga.type] || 0) + 1;
      if (!strongest || yoga.strength > strongest.strength) {
        strongest = { name: yoga.name, strength: yoga.strength, planets: yoga.planets };
      }
    }
    
    return { total: yogas.length, byType, strongest };
  }
}