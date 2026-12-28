import { Throttle } from '@nestjs/throttler';
import { Controller, UseGuards, Post, Body, Get, HttpCode, UploadedFile, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '@prisma/client';
import { AstrologyToolsGuard } from '../platform-settings/tools.guard';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min, MinLength } from 'class-validator';
import { BirthDto, CoupleDto, DayDto, MuhurtaDto, PersonsDto, PlaceDto } from './birth';
import { ChartService, Yoga } from './chart.service';
import { PlacesService } from './places.service';
import { VedicService } from './vedic.service';
import { HoroscopeService } from './horoscope.service';
import { PredictiveService } from './predictive.service';
import { RelationalService } from './relational.service';
import { RemedialService } from './remedial.service';
import { WesternService } from './western.service';
import { ChineseService } from './chinese.service';
import { TAROT_SPREADS, TarotService, TarotSpread } from './tarot.service';
import { PhysiognomyService, PhysiognomyInput } from './physiognomy.service';
import { PalmistryService, PalmistryInput } from './palmistry.service';
import { AstrologyConfigService } from './astrology-config.service';
import { AiProviderService } from '../ai/ai-provider.service';

/** Anybody can send one without an account, and it is held in memory. */
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

class PlaceSearchDto {
  @IsString()
  @MaxLength(100)
  q!: string;
}

class PrashnaDto extends PlaceDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  question!: string;

  /** When it was asked, now if left out */
  @IsOptional()
  @IsDateString()
  at?: string;
}

class TarotDrawDto {
  @IsIn(TAROT_SPREADS)
  spread!: TarotSpread;

  @IsString()
  @Length(1, 200)
  seed!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  question?: string;
}

class ChineseYearDto {
  @IsInt()
  @Min(1900)
  @Max(2100)
  year!: number;
}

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
    private readonly placesService: PlacesService,
  ) {}

  /** Not a GET: where somebody was born should not end up in the logs of web servers. */
  @Public()
  @Post('places')
  @HttpCode(200)
  findPlaces(@Body() { q }: PlaceSearchDto) {
    return this.placesService.find(q);
  }

  @Public()
  @Post('natal-chart')
  computeNatalChart(@Body() input: BirthDto) {
    return this.chartService.computeBirthChart(input);
  }

  @Public()
  @Post('panchang')
  getPanchang(@Body() day: DayDto) {
    return this.vedicService.getPanchang(day);
  }

  @Public()
  @Post('mangal-dosha')
  checkMangalDosha(@Body() input: BirthDto) {
    return this.vedicService.checkMangalDosha(input);
  }

  @Public()
  @Post('compatibility')
  computeCompatibility(@Body() body: CoupleDto) {
    return this.vedicService.computeCompatibility(body.groom, body.bride);
  }

  @Post('muhurta')
  findMuhurta(@Body() { purpose, ...day }: MuhurtaDto) {
    return this.vedicService.findMuhurta(purpose, day);
  }

  @Public()
  @Post('daily-horoscope')
  getDailyHoroscope(@Body() input: BirthDto) {
    return this.horoscopeService.getDailyHoroscope(input);
  }

  @Public()
  @Post('weekly-horoscope')
  getWeeklyHoroscope(@Body() input: BirthDto) {
    return this.horoscopeService.getWeeklyHoroscope(input);
  }

  @Public()
  @Post('monthly-horoscope')
  getMonthlyHoroscope(@Body() input: BirthDto) {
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
  getGochar(@Body() input: BirthDto) {
    return this.predictiveService.getGochar(input);
  }

  @Public()
  @Post('sade-sati')
  checkSadeSati(@Body() input: BirthDto) {
    return this.predictiveService.checkSadeSati(input);
  }

  @Public()
  @Post('planetary-returns')
  getPlanetaryReturns(@Body() input: BirthDto) {
    return this.predictiveService.getPlanetaryReturns(input);
  }

  @Public()
  @Post('double-transit')
  checkDoubleTransit(@Body() input: BirthDto) {
    return this.predictiveService.checkDoubleTransit(input);
  }

  @Public()
  @Post('chara-dasha')
  getCharaDasha(@Body() input: BirthDto) {
    return this.predictiveService.getCharaDasha(input);
  }

  // ── Level 8: Relational (synastry, composite, Nadi) ────────────────────────

  @Public()
  @Post('synastry')
  getSynastry(@Body() body: PersonsDto) {
    return this.relationalService.getSynastry(body.chartA, body.chartB);
  }

  @Public()
  @Post('composite-chart')
  getCompositeChart(@Body() body: PersonsDto) {
    return this.relationalService.getComposite(body.chartA, body.chartB);
  }

  @Public()
  @Post('nadi-check')
  checkNadi(@Body() body: PersonsDto) {
    return this.relationalService.checkNadi(body.chartA, body.chartB);
  }

  // ── Level 9-10: Prashna, Upayas, advanced Muhurta ──────────────────────────

  @Public()
  @Post('prashna')
  getPrashna(@Body() { question, at, ...place }: PrashnaDto) {
    return this.remedialService.getPrashna(question, at ? new Date(at) : new Date(), place);
  }

  @Public()
  @Post('remedies')
  getRemedies(@Body() input: BirthDto) {
    return this.remedialService.getRemedialReport(input);
  }

  @Public()
  @Post('muhurta-advanced')
  getAdvancedMuhurta(@Body() { purpose, ...day }: MuhurtaDto) {
    return this.remedialService.getAdvancedMuhurta(purpose, day);
  }

  // ── Extended engines: Western, Chinese, Tarot, Physiognomy ─────────────────

  @Public()
  @Post('western-chart')
  computeWesternChart(@Body() input: BirthDto) {
    return this.westernService.computeWesternChart(input);
  }

  @Public()
  @Post('bazi')
  computeBaZi(@Body() input: BirthDto) {
    return this.chineseService.computeBaZi(input);
  }

  @Public()
  @Post('chinese-zodiac')
  getChineseZodiac(@Body() body: ChineseYearDto) {
    return { animal: this.chineseService.getZodiac(body.year) };
  }

  @Public()
  @Post('chinese-compatibility')
  chineseCompatibility(@Body() { chartA, chartB }: PersonsDto) {
    return this.chineseService.computeCompatibility(chartA, chartB);
  }

  @Public()
  @Post('tarot-draw')
  tarotDraw(@Body() body: TarotDrawDto) {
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
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }))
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
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }))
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
  computeYogas(@Body() input: BirthDto) {
    const chart = this.chartService.computeBirthChart(input);
    return { yogas: chart.yogas, summary: this.getYogaSummary(chart.yogas) };
  }

  @Public()
  @Post('antardasha')
  getAntardasha(@Body() input: BirthDto) {
    const { vimshottariDasha: dasha } = this.chartService.computeBirthChart(input);
    if (!dasha) throw new BadRequestException('The time of birth is needed for this');
    return {
      current: {
        mahadasha: dasha.currentMahadasha,
        antardasha: dasha.currentAntardasha,
        startDate: dasha.currentPeriodStart,
        endDate: dasha.currentPeriodEnd,
      },
      upcoming: dasha.periods.filter((period) => period.startDate > new Date()).slice(0, 5),
    };
  }

  private getYogaSummary(yogas: Yoga[]): {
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