import { Controller, UseGuards, Post, Body, Get, Query, UploadedFile, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '@prisma/client';
import { AstrologyToolsGuard } from '../platform-settings/tools.guard';
import { ChartService, NatalChartInput } from './chart.service';
import { VedicService } from './vedic.service';
import { HoroscopeService } from './horoscope.service';
import { PredictiveService } from './predictive.service';
import { RelationalService } from './relational.service';
import { RemedialService } from './remedial.service';
import { WesternService, WesternChartInput } from './western.service';
import { ChineseService, BaZiInput } from './chinese.service';
import { TarotService, TarotSpread } from './tarot.service';
import { PhysiognomyService, PhysiognomyInput } from './physiognomy.service';
import { PalmistryService, PalmistryInput } from './palmistry.service';
import { AstrologyConfigService } from './astrology-config.service';
import { AiProviderService } from '../ai/ai-provider.service';

@Controller('astrology')
@UseGuards(AstrologyToolsGuard)
export class AstrologyController {
  constructor(
    private readonly chartService: ChartService,
    private readonly vedicService: VedicService,
    private readonly horoscopeService: HoroscopeService,
    private readonly predictiveService: PredictiveService,
    private readonly relationalService: RelationalService,
    private readonly remedialService: RemedialService,
    private readonly westernService: WesternService,
    private readonly chineseService: ChineseService,
    private readonly tarotService: TarotService,
    private readonly physiognomyService: PhysiognomyService,
    private readonly palmistryService: PalmistryService,
    private readonly configService: AstrologyConfigService,
    private readonly aiProviderService: AiProviderService,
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

  // ── Level 6-7: Predictive (Gochar, Sade Sati, returns, double transit) ────

  @Public()
  @Post('gochar')
  getGochar(@Body() input: NatalChartInput) {
    return this.predictiveService.getGochar(input);
  }

  @Public()
  @Post('sade-sati')
  checkSadeSati(@Body() input: NatalChartInput) {
    return this.predictiveService.checkSadeSati(input);
  }

  @Public()
  @Post('planetary-returns')
  getPlanetaryReturns(@Body() input: NatalChartInput) {
    return this.predictiveService.getPlanetaryReturns(input);
  }

  @Public()
  @Post('double-transit')
  checkDoubleTransit(@Body() input: NatalChartInput) {
    return this.predictiveService.checkDoubleTransit(input);
  }

  @Public()
  @Post('chara-dasha')
  getCharaDasha(@Body() input: NatalChartInput) {
    return this.predictiveService.getCharaDasha(input);
  }

  // ── Level 8: Relational (synastry, composite, Nadi) ────────────────────────

  @Public()
  @Post('synastry')
  getSynastry(
    @Body() body: { chartA: NatalChartInput; chartB: NatalChartInput },
  ) {
    return this.relationalService.getSynastry(body.chartA, body.chartB);
  }

  @Public()
  @Post('composite-chart')
  getCompositeChart(
    @Body() body: { chartA: NatalChartInput; chartB: NatalChartInput },
  ) {
    return this.relationalService.getComposite(body.chartA, body.chartB);
  }

  @Public()
  @Post('nadi-check')
  checkNadi(
    @Body() body: { chartA: NatalChartInput; chartB: NatalChartInput },
  ) {
    return this.relationalService.checkNadi(body.chartA, body.chartB);
  }

  // ── Level 9-10: Prashna, Upayas, advanced Muhurta ──────────────────────────

  @Public()
  @Post('prashna')
  getPrashna(
    @Body() body: { question: string; latitude?: number; longitude?: number; at?: string },
  ) {
    const geo = { latitude: body.latitude ?? 28.6139, longitude: body.longitude ?? 77.209 };
    const at = body.at ? new Date(body.at) : new Date();
    return this.remedialService.getPrashna(body.question, at, geo);
  }

  @Public()
  @Post('remedies')
  getRemedies(@Body() input: NatalChartInput) {
    return this.remedialService.getRemedialReport(input);
  }

  @Public()
  @Post('muhurta-advanced')
  getAdvancedMuhurta(
    @Body() body: { purpose: string; year: number; month: number; day: number; latitude?: number; longitude?: number },
  ) {
    const geo = { latitude: body.latitude ?? 28.6139, longitude: body.longitude ?? 77.209 };
    return this.remedialService.getAdvancedMuhurta(body.purpose, body.year, body.month, body.day, geo);
  }

  // ── Extended engines: Western, Chinese, Tarot, Physiognomy ─────────────────

  @Public()
  @Post('western-chart')
  computeWesternChart(@Body() input: WesternChartInput) {
    return this.westernService.computeWesternChart(input);
  }

  @Public()
  @Post('bazi')
  computeBaZi(@Body() input: BaZiInput) {
    return this.chineseService.computeBaZi(input);
  }

  @Public()
  @Post('chinese-zodiac')
  getChineseZodiac(@Body() body: { year: number }) {
    return { animal: this.chineseService.getZodiac(body.year) };
  }

  @Public()
  @Post('chinese-compatibility')
  chineseCompatibility(
    @Body() body: { personA: BaZiInput; personB: BaZiInput },
  ) {
    return this.chineseService.computeCompatibility(body.personA, body.personB);
  }

  @Public()
  @Post('tarot-draw')
  tarotDraw(
    @Body() body: { spread: TarotSpread; seed: string; question?: string },
  ) {
    return this.tarotService.drawSpread(body.spread, body.seed, body.question);
  }

  @Public()
  @Get('tarot-deck')
  getTarotDeck() {
    return this.tarotService.getDeck();
  }

  @Public()
  @Post('face-reading')
  faceReading(@Body() features: PhysiognomyInput) {
    return this.physiognomyService.readFeatures(features);
  }

  @Public()
  @Post('face-reading/photo')
  @UseInterceptors(FileInterceptor('file'))
  async faceReadingPhoto(
    @UploadedFile() file: { buffer: Buffer; mimetype: string; originalname: string },
  ) {
    if (!file) {
      throw new BadRequestException('An image file is required (field: file)');
    }
    // Accept any image format (jpeg, png, webp, gif, bmp, avif...);
    // reject everything else with a clear 400.
    if (!file.mimetype.startsWith('image/')) {
      throw new BadRequestException('Only image files are accepted');
    }
    const features = await this.aiProviderService.analyzeFacePhoto(
      file.buffer.toString('base64'),
      file.mimetype,
    );
    const reading = this.physiognomyService.readFeatures(features);
    return { extracted: features, reading };
  }

  @Public()
  @Post('palm-reading')
  palmReading(@Body() features: PalmistryInput) {
    return this.palmistryService.readFeatures(features);
  }

  @Public()
  @Post('palm-reading/photo')
  @UseInterceptors(FileInterceptor('file'))
  async palmReadingPhoto(
    @UploadedFile() file: { buffer: Buffer; mimetype: string; originalname: string },
  ) {
    if (!file) {
      throw new BadRequestException('An image file is required (field: file)');
    }
    // Accept any image format (jpeg, png, webp, gif, bmp, avif...);
    // reject everything else with a clear 400.
    if (!file.mimetype.startsWith('image/')) {
      throw new BadRequestException('Only image files are accepted');
    }
    const features = await this.aiProviderService.analyzePalmPhoto(
      file.buffer.toString('base64'),
      file.mimetype,
    );
    const reading = this.palmistryService.readFeatures(features);
    return { extracted: features, reading };
  }

  // ── Configuration ──────────────────────────────────────────────────────────

  @Public()
  @Get('config')
  getConfig() {
    return this.configService.snapshot();
  }

  @Roles(UserRole.ADMIN)
  @Post('config/override')
  overrideConfig(
    @Body() override: Partial<Record<string, unknown>>,
  ) {
    this.configService.override(override as any);
    return this.configService.snapshot();
  }

  @Roles(UserRole.ADMIN)
  @Post('config/reset')
  resetConfig() {
    this.configService.reset();
    return this.configService.snapshot();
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