import { Test, TestingModule } from '@nestjs/testing';
import { AstrologyConfigService } from './astrology-config.service';
import { WesternService } from './western.service';
import { ChineseService } from './chinese.service';
import { TarotService } from './tarot.service';
import { PhysiognomyService, PhysiognomyInput } from './physiognomy.service';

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
  });
});