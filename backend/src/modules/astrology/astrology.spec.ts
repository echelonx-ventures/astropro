import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { EphemerisService } from './ephemeris.service';
import { ChartService, NatalChartInput } from './chart.service';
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

describe('Astrology Module', () => {
  let ephemeris: EphemerisService;
  let chartService: ChartService;
  let vedicService: VedicService;
  let horoscopeService: HoroscopeService;
  let predictiveService: PredictiveService;
  let relationalService: RelationalService;
  let remedialService: RemedialService;

  // Test birth data: 1st Jan 1990, 12:00, New Delhi
  const testInput: NatalChartInput = {
    year: 1990,
    month: 1,
    day: 1,
    hour: 12,
    minute: 0,
    latitude: 28.6139, longitude: 77.2090, timeZone: 'Asia/Kolkata',
  };

  const delhi = (year: number, month: number, day: number) => ({ year, month, day, latitude: 28.6139, longitude: 77.209, timeZone: 'Asia/Kolkata' });

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        // Real config service with its built-in defaults (no DB, no file restore)
        AstrologyConfigService,
        EphemerisService,
        ChartService,
        VedicService,
        HoroscopeService,
        PredictiveService,
        RelationalService,
        RemedialService,
      ],
    }).compile();

    ephemeris = module.get<EphemerisService>(EphemerisService);
    chartService = module.get<ChartService>(ChartService);
    vedicService = module.get<VedicService>(VedicService);
    horoscopeService = module.get<HoroscopeService>(HoroscopeService);
    predictiveService = module.get<PredictiveService>(PredictiveService);
    relationalService = module.get<RelationalService>(RelationalService);
    remedialService = module.get<RemedialService>(RemedialService);
  });

  describe('EphemerisService', () => {
    it('should be defined', () => {
      expect(ephemeris).toBeDefined();
    });

    it('should compute full ephemeris for a valid date', () => {
      const result = ephemeris.positionsAt(new Date('1990-01-01T06:30:00Z'), testInput);
      expect(result).toBeDefined();
      expect(result.julianDay).toBeGreaterThan(0);
      expect(result.ayanamsa).toBeGreaterThan(0);
      expect(result.planets).toHaveLength(12); // 10 planets + Rahu + Ketu
      expect(result.sunSign).toBeDefined();
      expect(result.moonSign).toBeDefined();
    });

    it('should return valid planet positions', () => {
      const result = ephemeris.positionsAt(new Date('1990-01-01T06:30:00Z'), testInput);
      const sun = result.planets.find(p => p.name === 'Sun');
      expect(sun).toBeDefined();
      expect(sun!.siderealLongitude).toBeGreaterThanOrEqual(0);
      expect(sun!.siderealLongitude).toBeLessThan(360);
    });

    it('should compute nakshatra correctly', () => {
      const nak = ephemeris.getNakshatra(0); // 0 degrees = Ashwini
      expect(nak.name).toBe('Ashwini');
      expect(nak.lord).toBe('Ketu');
      expect(nak.pada).toBeGreaterThanOrEqual(1);
      expect(nak.pada).toBeLessThanOrEqual(4);
    });
  });

  describe('ChartService', () => {
    it('should be defined', () => {
      expect(chartService).toBeDefined();
    });

    it('should compute birth chart', () => {
      const chart = chartService.computeBirthChart(testInput);
      expect(chart).toBeDefined();
      expect(chart.ascendantSign).toBeDefined();
      expect(chart.sunSign).toBeDefined();
      expect(chart.moonSign).toBeDefined();
      expect(chart.planets).toBeDefined();
      expect(chart.planets.length).toBeGreaterThan(0);
    });

    it('should include divisional charts', () => {
      const chart = chartService.computeBirthChart(testInput);
      expect(chart.divisionalCharts).toHaveLength(16);
      expect(chart.divisionalCharts.some(dc => dc.chartType === 'D9')).toBe(true);
      expect(chart.divisionalCharts.some(dc => dc.chartType === 'D10')).toBe(true);
      expect(chart.divisionalCharts.some(dc => dc.chartType === 'D60')).toBe(true);
    });

    it('should compute Vimshottari dasha', () => {
      const chart = chartService.computeBirthChart(testInput);
      expect(chart.vimshottariDasha).toBeDefined();
      expect(chart.vimshottariDasha!.periods.length).toBeGreaterThan(0);
      expect(chart.vimshottariDasha!.currentMahadasha).toBeDefined();
      expect(chart.vimshottariDasha!.currentAntardasha).toBeDefined();
    });

    it('should detect yogas', () => {
      const chart = chartService.computeBirthChart(testInput);
      expect(chart.yogas).toBeDefined();
      expect(Array.isArray(chart.yogas)).toBe(true);
    });

    it('should have aspects computed', () => {
      const chart = chartService.computeBirthChart(testInput);
      expect(chart.aspects).toBeDefined();
      expect(Array.isArray(chart.aspects)).toBe(true);
    });

    it('should have planetary strengths', () => {
      const chart = chartService.computeBirthChart(testInput);
      expect(chart.strengths).toBeDefined();
      expect(chart.strengths.length).toBeGreaterThan(0);
      expect(chart.strengths[0].name).toBeDefined();
      expect(chart.strengths[0].dignity).toBeDefined();
    });

    it('should validate input and throw on invalid year', () => {
      const invalidInput = { ...testInput, year: 1800 };
      expect(() => chartService.computeBirthChart(invalidInput)).toThrow();
    });
  });

  describe('VedicService', () => {
    it('should be defined', () => {
      expect(vedicService).toBeDefined();
    });

    it('should compute panchang for a valid date', () => {
      const panchang = vedicService.getPanchang(delhi(1990, 1, 1));
      expect(panchang).toBeDefined();
      expect(panchang.tithi).toBeDefined();
      expect(panchang.nakshatra).toBeDefined();
      expect(panchang.tithi.name).toBeDefined();
    });

    it('should check Mangal dosha', () => {
      const dosha = vedicService.checkMangalDosha(testInput);
      expect(dosha).toBeDefined();
      expect(typeof dosha.hasDosha).toBe('boolean');
      expect(dosha.severity).toMatch(/none|mild|moderate|severe/);
    });

    it('should compute compatibility', () => {
      const groomInput: NatalChartInput = {
        year: 1990,
        month: 1,
        day: 1,
        hour: 12,
        latitude: 28.6139, longitude: 77.2090, timeZone: 'Asia/Kolkata',
      };
      const brideInput: NatalChartInput = {
        year: 1992,
        month: 6,
        day: 15,
        hour: 10,
        latitude: 19.0760, longitude: 72.8777, timeZone: 'Asia/Kolkata',
      };
      const compat = vedicService.computeCompatibility(groomInput, brideInput);
      expect(compat).toBeDefined();
      expect(compat.totalPoints).toBeGreaterThanOrEqual(0);
      expect(compat.maxPoints).toBe(36);
      expect(compat.percentage).toBeGreaterThanOrEqual(0);
      expect(compat.breakdown).toHaveLength(8); // Ashtakoota
    });

    it('should find muhurta', () => {
      const muhurta = vedicService.findMuhurta('marriage', delhi(1990, 1, 1));
      expect(muhurta).toBeDefined();
      expect(muhurta.purpose).toBe('marriage');
      expect(muhurta.quality).toMatch(/auspicious|neutral|inauspicious/);
    });
  });

  describe('HoroscopeService', () => {
    it('should be defined', () => {
      expect(horoscopeService).toBeDefined();
    });

    it('should generate daily horoscope', () => {
      const horoscope = horoscopeService.getDailyHoroscope(testInput);
      expect(horoscope).toBeDefined();
      expect(horoscope.date).toBeDefined();
      expect(horoscope.sunSign).toBeDefined();
      expect(horoscope.moonSign).toBeDefined();
      expect(horoscope.overall).toBeDefined();
      expect(horoscope.luckyNumber).toBeGreaterThanOrEqual(1);
      expect(horoscope.luckyNumber).toBeLessThanOrEqual(9);
    });

    it('should generate weekly horoscope', () => {
      const horoscope = horoscopeService.getWeeklyHoroscope(testInput);
      expect(horoscope).toBeDefined();
      expect(horoscope.weekStart).toBeDefined();
      expect(horoscope.weekEnd).toBeDefined();
      expect(horoscope.dailyReadings).toHaveLength(7);
    });

    it('should generate monthly horoscope', () => {
      const horoscope = horoscopeService.getMonthlyHoroscope(testInput);
      expect(horoscope).toBeDefined();
      expect(horoscope.month).toBeDefined();
      expect(horoscope.year).toBeGreaterThan(2000);
      expect(horoscope.weeklyPhases).toHaveLength(4);
      expect(horoscope.luckyDays.length).toBeGreaterThanOrEqual(1);
      expect(horoscope.luckyNumber).toBeGreaterThanOrEqual(1);
      expect(horoscope.luckyNumber).toBeLessThanOrEqual(9);
      expect(horoscope.themes).toBeDefined();
      expect(horoscope.currentMahadasha).toBeDefined();
    });

    it('should produce deterministic results for same input', () => {
      const h1 = horoscopeService.getDailyHoroscope(testInput);
      const h2 = horoscopeService.getDailyHoroscope(testInput);
      expect(h1.overall).toBe(h2.overall);
      expect(h1.luckyNumber).toBe(h2.luckyNumber);
    });
  });

  // ── Level 6-7: PredictiveService ───────────────────────────────────────────

  describe('PredictiveService', () => {
    const at = new Date('2025-06-15T04:30:00Z');

    it('getGochar returns transits with natal houses', () => {
      const g = predictiveService.getGochar(testInput, at);
      expect(g.natalMoonSign).toBeDefined();
      expect(g.transits.length).toBeGreaterThanOrEqual(7);
      for (const t of g.transits) {
        expect(t.transitSign).toBeDefined();
        expect(t.natalHouse).toBeGreaterThanOrEqual(1);
        expect(t.natalHouse).toBeLessThanOrEqual(12);
      }
      expect(g.moonTransit.nakshatra).toBeDefined();
      expect(g.overallInterpretation).toBeDefined();
    });

    it('checkSadeSati returns a consistent phase', () => {
      const s = predictiveService.checkSadeSati(testInput, at);
      expect(s.saturnSign).toBeDefined();
      expect(s.natalMoonSign).toBeDefined();
      expect(['pre', 'rising', 'peak', 'descending', 'post']).toContain(s.phase);
      expect(s.active ? s.affectedAreas.length : 0).toBeGreaterThanOrEqual(0);
    });

    it('getPlanetaryReturns covers major planets with finite dates', () => {
      const returns = predictiveService.getPlanetaryReturns(testInput, at);
      expect(returns.length).toBeGreaterThanOrEqual(7);
      for (const r of returns) {
        expect(r.periodYears).toBeGreaterThan(0);
        expect(r.nextReturnApprox).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(typeof r.active).toBe('boolean');
      }
      const saturn = returns.find(r => r.planet === 'Saturn');
      expect(saturn).toBeDefined();
      expect(saturn!.periodYears).toBeGreaterThan(29);
      expect(saturn!.periodYears).toBeLessThan(30);
    });

    it('checkDoubleTransit classifies Jupiter+Saturn positions', () => {
      const d = predictiveService.checkDoubleTransit(testInput, at);
      expect(d.jupiterHouseFromMoon).toBeGreaterThanOrEqual(1);
      expect(d.saturnHouseFromMoon).toBeGreaterThanOrEqual(1);
      expect(d.combination).toBeDefined();
      expect(d.interpretation).toBeDefined();
      expect(typeof d.favorable).toBe('boolean');
    });

    it('getCharaDasha starts in Moon sign and spans 12 signs', () => {
      const c = predictiveService.getCharaDasha(testInput, at);
      const natal = chartService.computeBirthChart(testInput);
      expect(c.periods).toHaveLength(12);
      expect(c.periods[0].sign).toBe(natal.moonSign); // Moon's own sign first
      expect(c.currentPeriod).not.toBeNull();
      expect(c.currentPeriod!.sign).toBeDefined();
    });
  });

  // ── Level 8: RelationalService ─────────────────────────────────────────────

  describe('RelationalService', () => {
    const partnerInput: NatalChartInput = {
      year: 1992, month: 3, day: 21, hour: 9, minute: 30,
      latitude: 28.6139, longitude: 77.209, timeZone: 'Asia/Kolkata',
    };

    it('getSynastry returns score, verdict and aspects', () => {
      const s = relationalService.getSynastry(testInput, partnerInput);
      expect(s.harmonyScore).toBeGreaterThanOrEqual(0);
      expect(s.harmonyScore).toBeLessThanOrEqual(100);
      expect(['excellent', 'good', 'average', 'challenging']).toContain(s.verdict);
      expect(s.aspects.length).toBeGreaterThanOrEqual(1);
      expect(s.moonConnection.emotionalBond).toBeGreaterThanOrEqual(0);
      expect(s.moonConnection.emotionalBond).toBeLessThanOrEqual(100);
      expect(Array.isArray(s.strengths)).toBe(true);
      expect(Array.isArray(s.challenges)).toBe(true);
    });

    it('getComposite returns midpoint chart with ascendant', () => {
      const c = relationalService.getComposite(testInput, partnerInput);
      expect(c.ascendantSign).toBeDefined();
      expect(c.planets.length).toBeGreaterThanOrEqual(7);
      expect(c.compositeThemes.length).toBeGreaterThanOrEqual(1);
      for (const p of c.planets) {
        expect(p.longitude).toBeGreaterThanOrEqual(0);
        expect(p.longitude).toBeLessThan(360);
      }
    });

    it('checkNadi returns compatible boolean with reading', () => {
      const n = relationalService.checkNadi(testInput, partnerInput);
      expect(['Adi', 'Madhya', 'Antya']).toContain(n.nadiA);
      expect(['Adi', 'Madhya', 'Antya']).toContain(n.nadiB);
      expect(typeof n.compatible).toBe('boolean');
      expect(n.reading).toContain('Nadi');
    });
  });

  // ── Level 9-10: RemedialService ────────────────────────────────────────────

  describe('RemedialService', () => {
    it('getPrashna answers a valid question moment', () => {
      const at = new Date('2025-06-15T06:15:00Z');
      const p = remedialService.getPrashna('Will the new job offer be confirmed?', at, delhi(2025, 6, 15));
      expect(p.question).toContain('job offer');
      expect(['favoured', 'unfavoured', 'neutral']).toContain(p.verdict);
      expect(p.ascendantSign).toBeDefined();
      expect(p.moonNakshatra).toBeDefined();
      expect(p.significators.length).toBeGreaterThanOrEqual(1);
      expect(p.advice.length).toBeGreaterThanOrEqual(2);
    });

    it('getPrashna rejects empty questions', () => {
      expect(() => remedialService.getPrashna('', new Date(), delhi(2025, 6, 15))).toThrow();
      expect(() => remedialService.getPrashna('  ', new Date(), delhi(2025, 6, 15))).toThrow();
    });

    it('getRemedialReport returns remedies for weak planets', () => {
      const r = remedialService.getRemedialReport(testInput);
      expect(r.chartSummary.ascendant).toBeDefined();
      expect(Array.isArray(r.remedies)).toBe(true);
      for (const rem of r.remedies) {
        expect(['critical', 'moderate', 'minor']).toContain(rem.severity);
        expect(rem.upayas.length).toBeGreaterThanOrEqual(1);
        const types = rem.upayas.map(u => u.type);
        expect(types).toContain('mantra');
      }
      expect(r.generalAdvice.length).toBeGreaterThanOrEqual(1);
    });

    it('getAdvancedMuhurta returns Choghadiya windows and Rahu Kaal', () => {
      const m = remedialService.getAdvancedMuhurta('Marriage', delhi(2025, 6, 15));
      expect(m.windows).toHaveLength(8);
      expect(m.rahuKaal!.start).toMatch(/^\d{2}:\d{2}$/);
      expect(m.rahuKaal!.end).toMatch(/^\d{2}:\d{2}$/);
      expect(['excellent', 'good', 'neutral', 'avoid']).toContain(m.verdict);
      expect(m.bestWindow === null || m.bestWindow.start).toBeDefined();
      expect(m.tithi).toBe('Krishna Chaturthi'); // the tithi at sunrise
      expect(m.weekdayLord).toBeDefined();
      expect(m.reasons.length).toBeGreaterThanOrEqual(2);
    });

    it('getAdvancedMuhurta Rahu Kaal falls within daytime', () => {
      const m = remedialService.getAdvancedMuhurta('Business', delhi(2025, 6, 15));
      const [rh, rm] = m.rahuKaal!.start.split(':').map(Number);
      const rahuHour = rh + rm / 60;
      expect(rahuHour).toBeGreaterThanOrEqual(5);
      expect(rahuHour).toBeLessThanOrEqual(19);
    });
  });

  // ── Validation edge cases (e2e-driven): bad input must be a 4xx, not a crash ──

  describe('Input validation edge cases', () => {
    let physiognomy: PhysiognomyService;
    let palmistry: PalmistryService;
    let tarot: TarotService;
    let chinese: ChineseService;

    beforeAll(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          EphemerisService,
          ChartService,
          PhysiognomyService,
          PalmistryService,
          TarotService,
          ChineseService,
          AstrologyConfigService,
        ],
      }).compile();
      physiognomy = module.get<PhysiognomyService>(PhysiognomyService);
      palmistry = module.get<PalmistryService>(PalmistryService);
      tarot = module.get<TarotService>(TarotService);
      chinese = module.get<ChineseService>(ChineseService);
    });

    it('computeBirthChart rejects out-of-range year with BadRequestException', () => {
      expect(() =>
        chartService.computeBirthChart({ ...testInput, year: 1800 }),
      ).toThrow(BadRequestException);
    });

    it('computeBirthChart rejects out-of-range month with BadRequestException', () => {
      expect(() =>
        chartService.computeBirthChart({ ...testInput, month: 13 }),
      ).toThrow(BadRequestException);
    });

    it('computeBirthChart rejects out-of-range geo latitude with BadRequestException', () => {
      expect(() =>
        chartService.computeBirthChart({ ...testInput, latitude: 95 }),
      ).toThrow(BadRequestException);
    });

    it('physiognomy readFeatures rejects invalid feature with BadRequestException', () => {
      expect(() =>
        physiognomy.readFeatures({
          faceShape: 'triangle' as any,
          foreheadHeight: 'medium',
          eyeShape: 'almond',
          noseShape: 'straight',
          lipShape: 'full',
          chinShape: 'rounded',
          earSize: 'medium',
          skinTone: 'golden',
        }),
      ).toThrow(BadRequestException);
    });

    it('tarot drawSpread rejects unknown spread with BadRequestException', () => {
      expect(() => tarot.drawSpread('unknown-spread' as any, 'seed')).toThrow(BadRequestException);
    });

    it('chinese computeBaZi rejects out-of-range year with BadRequestException', () => {
      expect(() =>
        chinese.computeBaZi(delhi(1800, 1, 1)),
      ).toThrow(BadRequestException);
    });

    it('palmistry readFeatures rejects invalid palm shape with BadRequestException', () => {
      expect(() =>
        palmistry.readFeatures({
          handShape: 'triangle' as any,
          palmThickness: 'medium',
          fingerLength: 'medium',
          thumbFlexibility: 'medium',
          lifeLine: 'long-deep',
          headLine: 'long-deep',
          heartLine: 'curved',
          fateLine: 'clear',
        }),
      ).toThrow(BadRequestException);
    });
  });

  describe('PalmistryService', () => {
    let palmistry: PalmistryService;
    const validFeatures = {
      handShape: 'square' as const,
      palmThickness: 'medium' as const,
      fingerLength: 'medium' as const,
      thumbFlexibility: 'medium' as const,
      lifeLine: 'long-deep' as const,
      headLine: 'long-deep' as const,
      heartLine: 'curved' as const,
      fateLine: 'clear' as const,
    };

    beforeAll(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [PalmistryService, AstrologyConfigService],
      }).compile();
      palmistry = module.get<PalmistryService>(PalmistryService);
    });

    it('should be defined', () => {
      expect(palmistry).toBeDefined();
    });

    it('should return a reading with all ten trait scores for valid features', () => {
      const reading = palmistry.readFeatures(validFeatures);
      expect(reading.handShape).toBe('square');
      expect(Object.keys(reading.traitScores).length).toBe(10);
      for (const score of Object.values(reading.traitScores)) {
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);
      }
      expect(reading.summary).toContain('square');
      expect(reading.strengths.length).toBe(3);
      expect(reading.cautions.length).toBe(3);
    });

    it('should be deterministic: identical features give identical readings', () => {
      const a = palmistry.readFeatures(validFeatures);
      const b = palmistry.readFeatures(validFeatures);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    });

    it('should accept any configured hand shape', () => {
      for (const shape of ['earth', 'air', 'water', 'fire', 'square', 'long'] as const) {
        const reading = palmistry.readFeatures({ ...validFeatures, handShape: shape });
        expect(reading.handShape).toBe(shape);
      }
    });

    it('should reject an invalid life line', () => {
      expect(() =>
        palmistry.readFeatures({ ...validFeatures, lifeLine: 'sparkly' as any }),
      ).toThrow(BadRequestException);
    });

    it('should reject a missing feature', () => {
      const partial: Record<string, unknown> = { ...validFeatures };
      delete partial.fateLine;
      expect(() => palmistry.readFeatures(partial as any)).toThrow(BadRequestException);
    });
  });
});
