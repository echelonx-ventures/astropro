import { Test, TestingModule } from '@nestjs/testing';
import { EphemerisService } from './ephemeris.service';
import { ChartService, NatalChartInput } from './chart.service';
import { VedicService } from './vedic.service';
import { HoroscopeService } from './horoscope.service';

describe('Astrology Module', () => {
  let ephemeris: EphemerisService;
  let chartService: ChartService;
  let vedicService: VedicService;
  let horoscopeService: HoroscopeService;

  // Test birth data: 1st Jan 1990, 12:00, New Delhi
  const testInput: NatalChartInput = {
    year: 1990,
    month: 1,
    day: 1,
    hour: 12,
    minute: 0,
    geo: { latitude: 28.6139, longitude: 77.2090 },
  };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [EphemerisService, ChartService, VedicService, HoroscopeService],
    }).compile();

    ephemeris = module.get<EphemerisService>(EphemerisService);
    chartService = module.get<ChartService>(ChartService);
    vedicService = module.get<VedicService>(VedicService);
    horoscopeService = module.get<HoroscopeService>(HoroscopeService);
  });

  describe('EphemerisService', () => {
    it('should be defined', () => {
      expect(ephemeris).toBeDefined();
    });

    it('should compute full ephemeris for a valid date', () => {
      const result = ephemeris.computeFullEphemeris(1990, 1, 1, 12, 0, testInput.geo);
      expect(result).toBeDefined();
      expect(result.julianDay).toBeGreaterThan(0);
      expect(result.ayanamsa).toBeGreaterThan(0);
      expect(result.planets).toHaveLength(12); // 10 planets + Rahu + Ketu
      expect(result.sunSign).toBeDefined();
      expect(result.moonSign).toBeDefined();
    });

    it('should return valid planet positions', () => {
      const result = ephemeris.computeFullEphemeris(1990, 1, 1, 12, 0, testInput.geo);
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
      expect(chart.divisionalCharts.length).toBeGreaterThan(15); // Shodashvarga (16+)
      expect(chart.divisionalCharts.some(dc => dc.chartType === 'D9')).toBe(true);
      expect(chart.divisionalCharts.some(dc => dc.chartType === 'D10')).toBe(true);
      expect(chart.divisionalCharts.some(dc => dc.chartType === 'D60')).toBe(true);
    });

    it('should compute Vimshottari dasha', () => {
      const chart = chartService.computeBirthChart(testInput);
      expect(chart.vimshottariDasha).toBeDefined();
      expect(chart.vimshottariDasha.periods.length).toBeGreaterThan(0);
      expect(chart.vimshottariDasha.currentMahadasha).toBeDefined();
      expect(chart.vimshottariDasha.currentAntardasha).toBeDefined();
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
      const panchang = vedicService.getPanchang(1990, 1, 1, testInput.geo);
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
        geo: { latitude: 28.6139, longitude: 77.2090 },
      };
      const brideInput: NatalChartInput = {
        year: 1992,
        month: 6,
        day: 15,
        hour: 10,
        geo: { latitude: 19.0760, longitude: 72.8777 },
      };
      const compat = vedicService.computeCompatibility(groomInput, brideInput);
      expect(compat).toBeDefined();
      expect(compat.totalPoints).toBeGreaterThanOrEqual(0);
      expect(compat.maxPoints).toBe(36);
      expect(compat.percentage).toBeGreaterThanOrEqual(0);
      expect(compat.breakdown).toHaveLength(8); // Ashtakoota
    });

    it('should find muhurta', () => {
      const muhurta = vedicService.findMuhurta('marriage', 1990, 1, 1, testInput.geo);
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
});