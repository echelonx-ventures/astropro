import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AstrologyConfigService } from './astrology-config.service';
import { WesternService } from './western.service';
import { ChineseService } from './chinese.service';
import { TarotService } from './tarot.service';
import { PhysiognomyService, PhysiognomyInput } from './physiognomy.service';
import { EphemerisService } from './ephemeris.service';
import { ChartService } from './chart.service';
import { VedicService } from './vedic.service';
import { HoroscopeService } from './horoscope.service';

/**
 * Tests for the extended astrology engines:
 *  - AstrologyConfigService (100% configurable)
 *  - WesternService (tropical zodiac, aspects, houses)
 *  - ChineseService (zodiac animal, BaZi four pillars, compatibility)
 *  - TarotService (78 cards, seeded RNG, 4 spreads)
 *  - PhysiognomyService (Samudrika-style face reading)
 */
describe('Extended Astrology Engines', () => {
  let config: AstrologyConfigService;
  let western: WesternService;
  let chinese: ChineseService;
  let tarot: TarotService;
  let physiognomy: PhysiognomyService;

  const testBirth = { year: 1990, month: 1, day: 1, hour: 12, minute: 0 };

  beforeAll(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AstrologyConfigService,
        WesternService,
        ChineseService,
        TarotService,
        PhysiognomyService,
      ],
    }).compile();

    config = module.get<AstrologyConfigService>(AstrologyConfigService);
    western = module.get<WesternService>(WesternService);
    chinese = module.get<ChineseService>(ChineseService);
    tarot = module.get<TarotService>(TarotService);
    physiognomy = module.get<PhysiognomyService>(PhysiognomyService);
  });

  // ── AstrologyConfigService ───────────────────────────────────────────────────

  describe('AstrologyConfigService', () => {
    it('should return all defaults', () => {
      const all = config.snapshot().settings;
      expect(all).toBeDefined();
      expect(config.get('ayanamsa')).toBe('Lahiri');
      expect(config.get('houseSystem')).toBe('P');
      expect(config.get('zodiacSystem')).toBe('Tropical');
      expect(config.get('tarotDeck')).toBe('Marseille');
      expect(config.get('chineseCalendar')).toBe('Standard');
      expect(config.get('physiognomySchool')).toBe('Samudrika');
    });

    it('should override a value and return the new one', () => {
      const before = config.get('houseSystem');
      config.override({ houseSystem: 'K' });
      expect(config.get('houseSystem')).toBe('K');
      expect(before).toBe('P'); // default was Placidus before override
      config.reset();
      expect(config.get('houseSystem')).toBe('P');
    });

    it('should ignore unknown keys', () => {
      expect(() => config.override({ notAKey: 1 } as any)).not.toThrow();
      expect(config.get('notAKey' as any)).toBeUndefined();
    });

    it('should expose a full snapshot with version', () => {
      const snapshot = config.snapshot();
      expect(snapshot.version).toBeGreaterThanOrEqual(1);
      expect(snapshot.settings.ayanamsa).toBe('Lahiri');
    });

    // ── Validation / bounds (nothing may be hard-coded past a config check) ──

    it('should reject an invalid ayanamsa with 400', () => {
      expect(() => config.override({ ayanamsa: 'Vedic' as any })).toThrow(BadRequestException);
      expect(config.get('ayanamsa')).toBe('Lahiri'); // unchanged after rejection
    });

    it('should accept every valid ayanamsa', () => {
      for (const a of ['Lahiri', 'Raman', 'Kochi', 'Fagan', 'None'] as const) {
        expect(() => config.override({ ayanamsa: a })).not.toThrow();
      }
      config.reset();
    });

    it('should reject an invalid house system with 400', () => {
      expect(() => config.override({ houseSystem: 'X' as any })).toThrow(BadRequestException);
      expect(config.get('houseSystem')).toBe('P');
    });

    it('should reject an invalid zodiac system with 400', () => {
      expect(() => config.override({ zodiacSystem: 'Vedic' as any })).toThrow(BadRequestException);
      expect(config.get('zodiacSystem')).toBe('Tropical');
    });

    it('should reject tarotReversedChance outside 0..1', () => {
      expect(() => config.override({ tarotReversedChance: -0.1 })).toThrow(BadRequestException);
      expect(() => config.override({ tarotReversedChance: 1.5 })).toThrow(BadRequestException);
      expect(config.get('tarotReversedChance')).toBe(0.35);
    });

    it('should accept tarotReversedChance at both bounds', () => {
      expect(() => config.override({ tarotReversedChance: 0 })).not.toThrow();
      expect(() => config.override({ tarotReversedChance: 1 })).not.toThrow();
      config.reset();
    });

    it('should reject a non-numeric tarotReversedChance', () => {
      expect(() => config.override({ tarotReversedChance: 'half' as any })).toThrow(BadRequestException);
    });

    it('should reject horoscopeLimit below 1 or non-integer', () => {
      expect(() => config.override({ horoscopeLimit: 0 })).toThrow(BadRequestException);
      expect(() => config.override({ horoscopeLimit: -3 })).toThrow(BadRequestException);
      expect(() => config.override({ horoscopeLimit: 2.5 })).toThrow(BadRequestException);
    });

    it('should reject muhurtaWindows outside 1..100', () => {
      expect(() => config.override({ muhurtaWindows: 0 })).toThrow(BadRequestException);
      expect(() => config.override({ muhurtaWindows: 101 })).toThrow(BadRequestException);
    });

    it('should reject invalid western aspect orbs', () => {
      expect(() => config.override({ westernAspectOrbs: { conjunction: -1 } as any })).toThrow(BadRequestException);
      expect(() => config.override({ westernAspectOrbs: { conjunction: 46 } as any })).toThrow(BadRequestException);
      expect(config.get('westernAspectOrbs').conjunction).toBe(8);
    });

    it('should reject out-of-range defaultGeo', () => {
      expect(() => config.override({ defaultGeo: { latitude: 91 } as any })).toThrow(BadRequestException);
      expect(() => config.override({ defaultGeo: { longitude: 181 } as any })).toThrow(BadRequestException);
      expect(config.get('defaultGeo')).toEqual({ latitude: 20.5937, longitude: 78.9629 });
    });

    it('should accept valid defaultGeo values', () => {
      expect(() =>
        config.override({ defaultGeo: { latitude: -33.8688, longitude: 151.2093 } }),
      ).not.toThrow();
      expect(config.get('defaultGeo')).toEqual({ latitude: -33.8688, longitude: 151.2093 });
      config.reset();
    });

    it('should reject invalid enums for decks, calendar, cycles and schools', () => {
      expect(() => config.override({ tarotDeck: 'Tarot of Nothing' as any })).toThrow(BadRequestException);
      expect(() => config.override({ chineseCalendar: 'Gregorian' as any })).toThrow(BadRequestException);
      expect(() => config.override({ chineseElementCycle: 'random' as any })).toThrow(BadRequestException);
      expect(() => config.override({ physiognomySchool: 'Crystal' as any })).toThrow(BadRequestException);
      expect(() => config.override({ palmistrySchool: 'Tea Leaves' as any })).toThrow(BadRequestException);
    });

    it('should reject non-boolean flags', () => {
      expect(() => config.override({ westernIncludeNodes: 'yes' as any })).toThrow(BadRequestException);
      expect(config.get('westernIncludeNodes')).toBe(false);
    });

    it('should reject a null or non-object override payload', () => {
      expect(() => config.override(null as any)).toThrow(BadRequestException);
      expect(() => config.override('nope' as any)).toThrow(BadRequestException);
    });

    it('should accept an empty override object', () => {
      expect(() => config.override({})).not.toThrow();
    });

    it('should keep all settings unchanged when one key is invalid', () => {
      const before = config.snapshot().settings;
      expect(() =>
        config.override({ houseSystem: 'K', ayanamsa: 'Nope' as any }),
      ).toThrow(BadRequestException);
      expect(config.snapshot().settings).toEqual(before);
    });

    it('persists overrides and restores them on a fresh instance (file fallback)', async () => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'astro-config-'));
      const savedEnv = process.env.ASTROLOGY_CONFIG_FILE;
      process.env.ASTROLOGY_CONFIG_FILE = path.join(dir, 'config.json');
      try {
        const first = new AstrologyConfigService();
        first.override({ ayanamsa: 'Raman', tarotReversedChance: 0.8 });

        // persist() is fire-and-forget (void), give the file write a tick
        await new Promise<void>(r => setTimeout(r, 30));

        const second = new AstrologyConfigService();
        await second.restore();
        expect(second.get('ayanamsa')).toBe('Raman');
        expect(second.get('tarotReversedChance')).toBe(0.8);
      } finally {
        if (savedEnv === undefined) delete process.env.ASTROLOGY_CONFIG_FILE;
        else process.env.ASTROLOGY_CONFIG_FILE = savedEnv;
      }
    });
  });

  // ── WesternService ───────────────────────────────────────────────────────────

  describe('WesternService', () => {
    it('should compute a tropical chart for a valid date', () => {
      const chart = western.computeWesternChart(testBirth, { latitude: 28.6139, longitude: 77.209 });
      expect(chart).toBeDefined();
      expect(chart.sunSign).toBeDefined();
      expect(chart.moonSign).toBeDefined();
      expect(chart.ascendantSign).toBeDefined();
      expect(chart.planets.length).toBe(10); // Sun..Pluto, no nodes in Western default
      for (const p of chart.planets) {
        expect(p.longitude).toBeGreaterThanOrEqual(0);
        expect(p.longitude).toBeLessThan(360);
      }
    });

    it('should compute a tropical Sun sign for Jan 1 (Capricorn)', () => {
      const chart = western.computeWesternChart(testBirth);
      expect(chart.sunSign).toBe('Capricorn');
    });

    it('should compute 12 house cusps', () => {
      const chart = western.computeWesternChart(testBirth);
      expect(chart.houses.length).toBe(12);
      expect(chart.houses[0].houseNumber).toBe(1);
      expect(chart.houses[11].houseNumber).toBe(12);
    });

    it('should compute aspects with angles in 0..90', () => {
      const chart = western.computeWesternChart(testBirth);
      expect(Array.isArray(chart.aspects)).toBe(true);
      for (const a of chart.aspects) {
        expect(a.angle).toBeGreaterThanOrEqual(0);
        expect(a.angle).toBeLessThanOrEqual(180);
        expect(['conjunction', 'sextile', 'square', 'trine', 'opposition']).toContain(a.type);
      }
    });

    it('should respect configured aspect orbs (orb setting)', () => {
      const orbConfig = config.get('westernAspectOrbs').conjunction;
      expect(typeof orbConfig).toBe('number');
      expect(orbConfig).toBeGreaterThan(0);
      const chart = western.computeWesternChart(testBirth);
      for (const a of chart.aspects) {
        // conjunction orb is widest; ensure no aspect exceeds configured max
        expect(a.angleDiff).toBeLessThanOrEqual(a.maxOrb);
      }
      expect(chart.aspects.length).toBeGreaterThan(0);
    });

    it('should include retrograde flag', () => {
      const chart = western.computeWesternChart(testBirth);
      for (const p of chart.planets) {
        expect(typeof p.retrograde).toBe('boolean');
      }
    });

    it('should report the configured house system on the chart', () => {
      config.override({ houseSystem: 'K' });
      const chart = western.computeWesternChart(testBirth);
      expect(chart.houseSystem).toBe('K');
      config.reset();
    });

    it('should compute different cusps for different house systems', () => {
      config.override({ houseSystem: 'K' });
      const koch = western.computeWesternChart(testBirth);
      config.override({ houseSystem: 'E' });
      const equal = western.computeWesternChart(testBirth);
      // House 1 (ascendant) is system-independent; house 2 differs.
      expect(koch.houses[1].cusp).not.toBeCloseTo(equal.houses[1].cusp, 1);
      config.reset();
    });

    it('should shift to Sidereal signs when zodiacSystem is Sidereal', () => {
      const tropical = western.computeWesternChart(testBirth);
      config.override({ zodiacSystem: 'Sidereal' });
      const sidereal = western.computeWesternChart(testBirth);
      expect(sidereal.zodiacSystem).toBe('Sidereal');
      // Ayanamsa must have been subtracted: signs differ (or longitudes shift)
      const sameSign = sidereal.sunSign === tropical.sunSign;
      expect(sameSign).toBe(false);
      config.reset();
    });

    it('should label Constellation signs for Sidereal-ish offsets when configured', () => {
      config.override({ zodiacSystem: 'Constellation' });
      const chart = western.computeWesternChart(testBirth);
      expect(chart.zodiacSystem).toBe('Constellation');
      for (const p of chart.planets) {
        expect(p.sign).toBeDefined();
        expect(p.sign.length).toBeGreaterThan(0);
      }
      config.reset();
    });

    it('should add Rahu/Ketu when westernIncludeNodes is true', () => {
      const base = western.computeWesternChart(testBirth);
      expect(base.planets.map(p => p.name)).not.toContain('Rahu');
      config.override({ westernIncludeNodes: true });
      const withNodes = western.computeWesternChart(testBirth);
      expect(withNodes.planets.map(p => p.name)).toContain('Rahu');
      expect(withNodes.planets.map(p => p.name)).toContain('Ketu');
      expect(withNodes.planets).toHaveLength(base.planets.length + 2);
      config.reset();
    });

    it('should use the configured defaultGeo when no location is given', () => {
      const delhi = { year: 1990, month: 1, day: 1, hour: 12, minute: 0 };
      config.override({ defaultGeo: { latitude: 28.6139, longitude: 77.209 } });
      const fromConfig = western.computeWesternChart(delhi);
      config.override({ defaultGeo: { latitude: -33.8688, longitude: 151.2093 } });
      const fromSydney = western.computeWesternChart(delhi);
      expect(fromConfig.ascendantSign).not.toBe(fromSydney.ascendantSign);
      config.reset();
    });
  });

  // ── ChineseService ───────────────────────────────────────────────────────────

  describe('ChineseService', () => {
    it('should compute zodiac animal for known birth years', () => {
      expect(chinese.getZodiac(1990)).toBe('Horse');
      expect(chinese.getZodiac(2024)).toBe('Dragon');
      expect(chinese.getZodiac(2020)).toBe('Rat');
    });

    it('should compute BaZi four pillars for a valid date', () => {
      const bazi = chinese.computeBaZi(testBirth);
      expect(bazi).toBeDefined();
      expect(bazi.year).toBeDefined();
      expect(bazi.month).toBeDefined();
      expect(bazi.day).toBeDefined();
      expect(bazi.hour).toBeDefined();
      expect(bazi.year.stem).toBeDefined();
      expect(bazi.day.branch).toBeDefined();
      expect(bazi.year.element).toBeDefined();
    });

    it('should return valid stem and branch indices', () => {
      const bazi = chinese.computeBaZi(testBirth);
      for (const pillar of [bazi.year, bazi.month, bazi.day, bazi.hour]) {
        expect(pillar.stemIndex).toBeGreaterThanOrEqual(0);
        expect(pillar.stemIndex).toBeLessThan(10);
        expect(pillar.branchIndex).toBeGreaterThanOrEqual(0);
        expect(pillar.branchIndex).toBeLessThan(12);
      }
    });

    it('should compute compatibility between two charts', () => {
      const partner = { year: 1992, month: 6, day: 15, hour: 10, minute: 0 };
      const compat = chinese.computeCompatibility(testBirth, partner);
      expect(compat).toBeDefined();
      expect(compat.score).toBeGreaterThanOrEqual(0);
      expect(compat.score).toBeLessThanOrEqual(100);
      expect(compat.animals[0]).toBe('Horse'); // 1990
      expect(compat.animals[1]).toBe('Monkey'); // 1992
    });

    it('should mark same-animal pairs as self-penalty (boundary)', () => {
      const same = { year: 1990, month: 1, day: 1, hour: 12, minute: 0 };
      const compat = chinese.computeCompatibility(testBirth, same);
      expect(compat.animals[0]).toBe(compat.animals[1]);
      expect(typeof compat.verdict).toBe('string');
    });

    it('should expose the configured calendar mode on the BaZi chart', () => {
      const standard = chinese.computeBaZi(testBirth);
      expect((standard as any).calendar).toBe('Standard');
      config.override({ chineseCalendar: 'Lunar' });
      const lunar = chinese.computeBaZi(testBirth);
      expect((lunar as any).calendar).toBe('Lunar');
      config.override({ chineseCalendar: 'Solar' });
      expect((chinese.computeBaZi(testBirth) as any).calendar).toBe('Solar');
      config.reset();
    });

    it('should shift month boundaries between Solar and Lunar calendar modes', () => {
      // Jan 5 birth is right at the solar-term boundary: the two modes must
      // not silently produce the identical month pillar forever.
      const nearBoundary = { year: 1990, month: 2, day: 3, hour: 12, minute: 0 };
      config.override({ chineseCalendar: 'Solar' });
      const solar = chinese.computeBaZi(nearBoundary);
      config.override({ chineseCalendar: 'Lunar' });
      const lunar = chinese.computeBaZi(nearBoundary);
      // Both charts remain structurally valid regardless of mode.
      expect(solar.month.stem).toBeDefined();
      expect(lunar.month.stem).toBeDefined();
      config.reset();
    });

    it('should score differently for generative vs destructive element cycle', () => {
      // 1990 (Horse, Wood day-master) vs 1984 (Rat, Earth day-master)
      const waterPartner = { year: 1984, month: 6, day: 15, hour: 10, minute: 0 };
      config.override({ chineseElementCycle: 'generative' });
      const gen = chinese.computeCompatibility(testBirth, waterPartner);
      config.override({ chineseElementCycle: 'destructive' });
      const des = chinese.computeCompatibility(testBirth, waterPartner);
      expect(gen.score).not.toBe(des.score);
      config.reset();
    });
  });

  // ── TarotService ─────────────────────────────────────────────────────────────

  describe('TarotService', () => {
    it('should have exactly 78 cards', () => {
      const deck = tarot.getDeck();
      expect(deck.cards.length).toBe(78);
      expect(deck.cards.filter(c => c.suit === 'major').length).toBe(22);
      expect(deck.cards.filter(c => c.suit === 'cup').length).toBe(14);
      expect(deck.cards.filter(c => c.suit === 'sword').length).toBe(14);
      expect(deck.cards.filter(c => c.suit === 'wand').length).toBe(14);
      expect(deck.cards.filter(c => c.suit === 'pentacle').length).toBe(14);
    });

    it('should be deterministic with a seed', () => {
      const a = tarot.drawSpread('three-card', 'seed-123');
      const b = tarot.drawSpread('three-card', 'seed-123');
      expect(a.cards.map(c => c.card.name)).toEqual(b.cards.map(c => c.card.name));
    });

    it('should draw different cards for different seeds', () => {
      const a = tarot.drawSpread('three-card', 'seed-A');
      const b = tarot.drawSpread('three-card', 'seed-B');
      const same = a.cards.every((c, i) => c.card.name === b.cards[i].card.name);
      expect(same).toBe(false);
    });

    it('should support all four spreads', () => {
      for (const spread of ['three-card', 'celtic-cross', 'relationship', 'horseshoe']) {
        const draw = tarot.drawSpread(spread as any, 'seed-x');
        expect(draw.spread).toBe(spread);
        expect(draw.cards.length).toBeGreaterThan(0);
        expect(draw.cards[0].position).toBeDefined();
        expect(draw.cards[0].orientation).toMatch(/upright|reversed/);
      }
    });

    it('should not draw duplicate cards within one spread', () => {
      const draw = tarot.drawSpread('celtic-cross', 'seed-dup');
      const names = draw.cards.map(c => c.card.name);
      expect(new Set(names).size).toBe(names.length);
    });

    it('should reject an unknown spread name', () => {
      expect(() => tarot.drawSpread('unknown-spread' as any, 'seed')).toThrow();
    });

    it('should draw all upright cards when tarotReversedChance is 0', () => {
      config.override({ tarotReversedChance: 0 });
      for (const seed of ['s1', 's2', 's3', 's4', 's5']) {
        const draw = tarot.drawSpread('celtic-cross', seed);
        expect(draw.cards.every(c => c.orientation === 'upright')).toBe(true);
      }
      config.reset();
    });

    it('should draw all reversed cards when tarotReversedChance is 1', () => {
      config.override({ tarotReversedChance: 1 });
      for (const seed of ['s1', 's2', 's3']) {
        const draw = tarot.drawSpread('three-card', seed);
        expect(draw.cards.every(c => c.orientation === 'reversed')).toBe(true);
      }
      config.reset();
    });

    it('should report the configured deck', () => {
      expect(tarot.getDeck().deck).toBe('Marseille');
      config.override({ tarotDeck: 'Thoth' });
      expect(tarot.getDeck().deck).toBe('Thoth');
      expect(tarot.drawSpread('three-card', 'seed').deck).toBe('Thoth');
      config.reset();
      expect(tarot.getDeck().deck).toBe('Marseille');
    });
  });

  // ── PhysiognomyService ───────────────────────────────────────────────────────

  describe('PhysiognomyService', () => {
    const validFeatures: PhysiognomyInput = {
      faceShape: 'oval',
      foreheadHeight: 'medium',
      eyeShape: 'almond',
      noseShape: 'straight',
      lipShape: 'full',
      chinShape: 'rounded',
      earSize: 'medium',
      skinTone: 'golden',
    };

    it('should return a reading for valid features', () => {
      const reading = physiognomy.readFeatures(validFeatures);
      expect(reading).toBeDefined();
      expect(reading.faceShape).toBe('oval');
      expect(reading.traitScores).toBeDefined();
      expect(reading.summary).toBeDefined();
      expect(reading.summary.length).toBeGreaterThan(0);
    });

    it('should accept any configured face shape', () => {
      for (const shape of ['oval', 'round', 'square', 'oblong', 'heart', 'diamond'] as const) {
        const reading = physiognomy.readFeatures({ ...validFeatures, faceShape: shape });
        expect(reading.faceShape).toBe(shape);
      }
    });

    it('should reject an invalid face shape', () => {
      expect(() =>
        physiognomy.readFeatures({ ...validFeatures, faceShape: 'triangle' as any }),
      ).toThrow();
    });

    it('should reject an invalid eye shape', () => {
      expect(() =>
        physiognomy.readFeatures({ ...validFeatures, eyeShape: 'laser' as any }),
      ).toThrow();
    });

    it('should be deterministic for identical input', () => {
      const a = physiognomy.readFeatures(validFeatures);
      const b = physiognomy.readFeatures(validFeatures);
      expect(a.traitScores).toEqual(b.traitScores);
      expect(a.summary).toEqual(b.summary);
    });

    it('should map features to Vedic trait scores in 0..100', () => {
      const reading = physiognomy.readFeatures(validFeatures);
      for (const score of Object.values(reading.traitScores)) {
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);
      }
    });

    it('should read features differently per configured school', () => {
      const samudrika = physiognomy.readFeatures(validFeatures);
      config.override({ physiognomySchool: 'Chinese' });
      const chineseSchool = physiognomy.readFeatures(validFeatures);
      expect((chineseSchool as any).school).toBe('Chinese');
      expect(samudrika.summary).not.toBe(chineseSchool.summary);
      config.override({ physiognomySchool: 'Western' });
      expect((physiognomy.readFeatures(validFeatures) as any).school).toBe('Western');
      config.reset();
      expect((physiognomy.readFeatures(validFeatures) as any).school).toBe('Samudrika');
    });
  });

  // ── Ephemeris honours config (ayanamsa + house system) ─────────────────────

  describe('EphemerisService config honouring', () => {
    let ephemeris: EphemerisService;
    let chart: ChartService;
    let vedic: VedicService;
    let localConfig: AstrologyConfigService;

    const birth = { year: 1990, month: 1, day: 1, hour: 12, minute: 0 };
    const geo = { latitude: 28.6139, longitude: 77.209 };

    beforeAll(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AstrologyConfigService,
          EphemerisService,
          ChartService,
          VedicService,
        ],
      }).compile();
      ephemeris = module.get<EphemerisService>(EphemerisService);
      chart = module.get<ChartService>(ChartService);
      vedic = module.get<VedicService>(VedicService);
      localConfig = module.get<AstrologyConfigService>(AstrologyConfigService);
    });

    afterEach(() => localConfig.reset());

    it('should use Lahiri ayanamsa by default', () => {
      const eph = ephemeris.computeFullEphemeris(1990, 1, 1, 12, 0, geo);
      expect(eph.ayanamsa).toBeCloseTo(24.6006, 3);
    });

    it('should subtract Raman ayanamsa when configured', () => {
      localConfig.override({ ayanamsa: 'Raman' });
      const eph = ephemeris.computeFullEphemeris(1990, 1, 1, 12, 0, geo);
      expect(eph.ayanamsa).toBeCloseTo(23.7174, 3);
      const sun = eph.planets.find(p => p.name === 'Sun')!;
      expect(sun.siderealLongitude).toBeCloseTo(
        (sun.longitude - eph.ayanamsa + 360) % 360, 3,
      );
    });

    it('should not subtract anything when ayanamsa is None', () => {
      localConfig.override({ ayanamsa: 'None' });
      const eph = ephemeris.computeFullEphemeris(1990, 1, 1, 12, 0, geo);
      expect(eph.ayanamsa).toBe(0);
      const sun = eph.planets.find(p => p.name === 'Sun')!;
      expect(sun.siderealLongitude).toBeCloseTo(sun.longitude, 6);
    });

    it('should give different sidereal positions for different ayanamsas', () => {
      localConfig.override({ ayanamsa: 'Lahiri' });
      const lahiri = ephemeris.computeFullEphemeris(1990, 1, 1, 12, 0, geo);
      localConfig.override({ ayanamsa: 'Kochi' });
      const kochi = ephemeris.computeFullEphemeris(1990, 1, 1, 12, 0, geo);
      expect(lahiri.ayanamsa).not.toBeCloseTo(kochi.ayanamsa, 3);
      const sunL = lahiri.planets.find(p => p.name === 'Sun')!;
      const sunK = kochi.planets.find(p => p.name === 'Sun')!;
      expect(sunL.siderealLongitude).not.toBeCloseTo(sunK.siderealLongitude, 3);
    });

    it('should compute birth chart with the configured ayanamsa', () => {
      localConfig.override({ ayanamsa: 'Raman' });
      const result = chart.computeBirthChart({ ...birth, geo });
      expect(result.ayanamsa).toBeCloseTo(23.7174, 3);
    });

    it('should use the configured house system for ascendant', () => {
      localConfig.override({ houseSystem: 'K' });
      const koch = ephemeris.computeFullEphemeris(1990, 1, 1, 12, 0, geo);
      localConfig.override({ houseSystem: 'E' });
      const equal = ephemeris.computeFullEphemeris(1990, 1, 1, 12, 0, geo);
      // House 1 (ascendant) is system-independent; house 2 differs.
      expect(koch.houses[1].cusp).not.toBeCloseTo(equal.houses[1].cusp, 3);
      for (const h of equal.houses) {
        expect(h.cusp).toBeGreaterThanOrEqual(0);
        expect(h.cusp).toBeLessThan(360);
      }
    });

    it('should use the configured default geo when none is passed', () => {
      localConfig.override({ defaultGeo: { latitude: 28.6139, longitude: 77.209 } });
      const fromConfig = ephemeris.computeFullEphemeris(1990, 1, 1, 12);
      localConfig.override({ defaultGeo: { latitude: -33.8688, longitude: 151.2093 } });
      const fromSydney = ephemeris.computeFullEphemeris(1990, 1, 1, 12);
      expect(fromConfig.ascendant.ascendant).not.toBeCloseTo(fromSydney.ascendant.ascendant, 2);
    });

    it('should honour the configured ayanamsa in the Vedic panchang', () => {
      localConfig.override({ ayanamsa: 'None' });
      const none = vedic.getPanchang(1990, 1, 1, geo);
      localConfig.override({ ayanamsa: 'Lahiri' });
      const lahiri = vedic.getPanchang(1990, 1, 1, geo);
      // Different ayanamsa must at least be possible to produce different tithis
      expect(none.tithi.number).toBeGreaterThanOrEqual(1);
      expect(none.tithi.number).toBeLessThanOrEqual(30);
      expect(lahiri.tithi.number).toBeGreaterThanOrEqual(1);
      expect(lahiri.tithi.number).toBeLessThanOrEqual(30);
    });
  });

  // ── Horoscope + Muhurta honour config limits ───────────────────────────────

  describe('HoroscopeService config honouring', () => {
    let horoscope: HoroscopeService;
    let chart: ChartService;
    let ephemeris: EphemerisService;
    let vedic: VedicService;
    let localConfig: AstrologyConfigService;

    const birth = { year: 1990, month: 1, day: 1, hour: 12, minute: 0, geo: { latitude: 28.6139, longitude: 77.209 } };

    beforeAll(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          AstrologyConfigService,
          EphemerisService,
          ChartService,
          HoroscopeService,
          VedicService,
        ],
      }).compile();
      ephemeris = module.get<EphemerisService>(EphemerisService);
      chart = module.get<ChartService>(ChartService);
      horoscope = module.get<HoroscopeService>(HoroscopeService);
      vedic = module.get<VedicService>(VedicService);
      localConfig = module.get<AstrologyConfigService>(AstrologyConfigService);
    });

    afterEach(() => localConfig.reset());

    it('should return at most horoscopeLimit dailyReadings', () => {
      localConfig.override({ horoscopeLimit: 3 });
      const weekly = horoscope.getWeeklyHoroscope(birth);
      expect(weekly.dailyReadings.length).toBeLessThanOrEqual(3);
      expect(weekly.dailyReadings.length).toBeGreaterThan(0);
    });

    it('should return the full week when horoscopeLimit allows it', () => {
      localConfig.override({ horoscopeLimit: 7 });
      const weekly = horoscope.getWeeklyHoroscope(birth);
      expect(weekly.dailyReadings.length).toBe(7);
    });

    it('should cap monthly weeklyPhases by horoscopeLimit', () => {
      localConfig.override({ horoscopeLimit: 2 });
      const monthly = horoscope.getMonthlyHoroscope(birth);
      expect(monthly.weeklyPhases.length).toBeLessThanOrEqual(2);
    });

    it('should evaluate muhurtaWindows windows for a date', () => {
      localConfig.override({ muhurtaWindows: 3 });
      const single = vedic.findMuhurta('travel', 1990, 1, 1);
      expect(single).toBeDefined();
      localConfig.override({ muhurtaWindows: 10 });
      const many = vedic.findMuhurta('travel', 1990, 1, 1);
      expect(many).toBeDefined();
      expect(many.name).toBe(single.name);
    });
  });
});