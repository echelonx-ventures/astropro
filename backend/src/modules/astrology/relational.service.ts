import { Injectable } from '@nestjs/common';
import { ChartService, BirthChartResult, NatalChartInput } from './chart.service';
import { EphemerisService } from './ephemeris.service';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SynastryAspect {
  planetA: string;
  planetB: string;
  aspect: string; // 'conjunction' | 'trine' | 'sextile' | 'square' | 'opposition' | 'vedic-7th' etc
  harmony: number; // -5 (worst) .. +5 (best)
  reading: string;
}

export interface SynastryResult {
  harmonyScore: number; // 0..100
  verdict: 'excellent' | 'good' | 'average' | 'challenging';
  aspects: SynastryAspect[];
  moonConnection: {
    moonSignA: string;
    moonSignB: string;
    emotionalBond: number; // 0..100
    reading: string;
  };
  strengths: string[];
  challenges: string[];
}

export interface CompositeChart {
  ascendantSign: string;
  planets: { name: string; sign: string; longitude: number }[];
  compositeThemes: {
    focus: string;
    description: string;
  }[];
}

export interface NadiResult {
  nadiA: string;
  nadiB: string;
  compatible: boolean;
  reading: string;
  method: 'Moon-nakshatra based (simplified traditional)';
}

const SIGNS = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
               'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'];

// Aspect weights: sign distance (1..12) -> harmony. Vedic synastry weights 7th (opposition) heaviest.
const ASPECT_HARMONY: Record<number, number> = {
  1: 3,  // semi-sextile: mild familiarity
  2: -2, // 3rd from: minor tension
  3: 4,  // sextile-ish (trine in tropical): supportive
  4: -4, // square: friction
  5: 2,  // quincunx-ish: adjustment needed
  6: -5, // opposition in Vedic (7th house): intense, karmic
  7: 5,  // Vedic trine (7th from each other in zodiac count 7): harmonious
  8: -4,
  9: 4,  // Vedic trine: very supportive
  10: -2,
  11: 3,
  0: 5,  // conjunction: powerful merging
};

const PLANET_ASPECT_READINGS: Record<string, Record<string, string>> = {};

function aspectLabel(diff: number): string {
  if (diff === 0) return 'conjunction';
  if (diff === 3 || diff === 9) return 'trine';
  if (diff === 6) return 'opposition';
  if (diff === 4) return 'square';
  if (diff === 2 || diff === 10) return 'minor-trinity';
  return 'neutral';
}

@Injectable()
export class RelationalService {
  constructor(
    private readonly chartService: ChartService,
    private readonly ephemeris: EphemerisService,
  ) {}

  // ── Level 8: Synastry (cross-chart aspect analysis) ────────────────────────

  getSynastry(chartA: NatalChartInput, chartB: NatalChartInput): SynastryResult {
    const natalA = this.chartService.computeBirthChart(chartA);
    const natalB = this.chartService.computeBirthChart(chartB);

    const planetsA = natalA.planets;
    const planetsB = natalB.planets;

    const aspects: SynastryAspect[] = [];
    let totalScore = 0;
    let maxScore = 0;

    for (const pa of planetsA) {
      for (const pb of planetsB) {
        let diff = Math.abs(pa.siderealLongitude - pb.siderealLongitude) % 360;
        if (diff > 180) diff = 360 - diff;
        const signDiff = Math.round(diff / 30) % 12;

        // Only count meaningful aspects (within orb-ish sign distances)
        if (signDiff === 0 || [2, 3, 4, 6, 7, 9, 10].includes(signDiff)) {
          const harmony = ASPECT_HARMONY[signDiff] ?? 0;
          totalScore += harmony;
          maxScore += 5;
          aspects.push({
            planetA: pa.name,
            planetB: pb.name,
            aspect: aspectLabel(signDiff),
            harmony,
            reading: this.aspectReading(pa.name, pb.name, harmony),
          });
        }
      }
    }

    const harmonyScore = maxScore > 0
      ? Math.round(((totalScore + maxScore) / (2 * maxScore)) * 100)
      : 50;

    const moonA = planetsA.find(p => p.name === 'Moon')!;
    const moonB = planetsB.find(p => p.name === 'Moon')!;
    let moonDiff = Math.abs(moonA.siderealLongitude - moonB.siderealLongitude) % 360;
    if (moonDiff > 180) moonDiff = 360 - moonDiff;
    const moonSignDiff = Math.round(moonDiff / 30) % 12;
    const emotionalBond = Math.round(((ASPECT_HARMONY[moonSignDiff] ?? 0) + 5) * 10);

    const strengths = aspects.filter(a => a.harmony >= 3).map(a => `${a.planetA}-${a.planetB}: ${a.reading}`);
    const challenges = aspects.filter(a => a.harmony <= -3).map(a => `${a.planetA}-${a.planetB}: ${a.reading}`);

    return {
      harmonyScore,
      verdict: this.verdict(harmonyScore),
      aspects: aspects.sort((a, b) => b.harmony - a.harmony),
      moonConnection: {
        moonSignA: moonA.sign,
        moonSignB: moonB.sign,
        emotionalBond,
        reading: this.moonReading(moonA.sign, moonB.sign, moonSignDiff),
      },
      strengths: strengths.slice(0, 5),
      challenges: challenges.slice(0, 5),
    };
  }

  private verdict(score: number): SynastryResult['verdict'] {
    if (score >= 75) return 'excellent';
    if (score >= 60) return 'good';
    if (score >= 45) return 'average';
    return 'challenging';
  }

  private aspectReading(planetA: string, planetB: string, harmony: number): string {
    const positive: Record<string, string> = {
      Sun: 'core identity blends well',
      Moon: 'emotional needs resonate',
      Mercury: 'communication flows naturally',
      Venus: 'affection and aesthetics align',
      Mars: 'shared drive and initiative',
      Jupiter: 'values and growth direction align',
      Saturn: 'stable, committed foundation',
      Rahu: 'exciting mutual ambition',
      Ketu: 'deep karmic recognition',
    };
    const p = harmony >= 0 ? planetB : planetA;
    const verb = harmony >= 0 ? 'supports' : 'challenges';
    return `${(positive[p] ?? 'this pairing')} - ${verb} the connection`;
  }

  private moonReading(signA: string, signB: string, diff: number): string {
    if (diff === 0) return 'Same emotional wavelength - instinctive understanding';
    if (diff === 7) return 'Complementary emotional styles - balanced give and take';
    if ([3, 9].includes(diff)) return 'Emotionally nourishing pair - mutual uplift';
    if ([4, 6].includes(diff)) return 'Emotional friction points - requires conscious patience';
    return `${signA} and ${signB} moons: different rhythms, learnable with awareness`;
  }

  // ── Level 8: Composite chart (midpoint of two charts) ──────────────────────

  getComposite(chartA: NatalChartInput, chartB: NatalChartInput): CompositeChart {
    const natalA = this.chartService.computeBirthChart(chartA);
    const natalB = this.chartService.computeBirthChart(chartB);

    const compositePlanets = natalA.planets.map((pa, i) => {
      const pb = natalB.planets[i];
      // Midpoint of the two longitudes (handling wrap-around)
      let a = pa.siderealLongitude;
      let b = pb?.siderealLongitude ?? a;
      if (Math.abs(a - b) > 180) {
        // take midpoint the short way around 360
        const mid = ((a + b + 360) / 2) % 360;
        a = mid; b = mid;
      } else {
        a = (a + b) / 2;
      }
      return {
        name: pa.name,
        longitude: Math.round(a * 1000) / 1000,
        sign: SIGNS[Math.floor(a / 30) % 12],
      };
    });

    // Composite ascendant: midpoint of both ascendants
    let ascA = this.signIndexOf(natalA.ascendantSign) * 30 + 15;
    let ascB = this.signIndexOf(natalB.ascendantSign) * 30 + 15;
    let ascMid: number;
    if (Math.abs(ascA - ascB) > 180) {
      ascMid = ((ascA + ascB + 360) / 2) % 360;
    } else {
      ascMid = (ascA + ascB) / 2;
    }

    return {
      ascendantSign: SIGNS[Math.floor(ascMid / 30) % 12],
      planets: compositePlanets,
      compositeThemes: this.compositeThemes(compositePlanets),
    };
  }

  private signIndexOf(name: string): number {
    return SIGNS.indexOf(name);
  }

  private compositeThemes(planets: { name: string; sign: string }[]): CompositeChart['compositeThemes'] {
    const jupiter = planets.find(p => p.name === 'Jupiter');
    const venus = planets.find(p => p.name === 'Venus');
    const mars = planets.find(p => p.name === 'Mars');
    const saturn = planets.find(p => p.name === 'Saturn');

    const themes: CompositeChart['compositeThemes'] = [];
    if (jupiter) themes.push({ focus: 'Growth', description: `Shared purpose expands through ${jupiter.sign} themes - learning together` });
    if (venus) themes.push({ focus: 'Harmony', description: `${venus.sign} Venus: the relationship's love language` });
    if (mars) themes.push({ focus: 'Action', description: `${mars.sign} Mars: how the pair pursues goals together` });
    if (saturn) themes.push({ focus: 'Commitment', description: `${saturn.sign} Saturn: the structure that keeps the bond durable` });
    return themes;
  }

  // ── Level 11: Nadi dosha check (Moon-nakshatra based, simplified) ──────────

  checkNadi(chartA: NatalChartInput, chartB: NatalChartInput): NadiResult {
    const natalA = this.chartService.computeBirthChart(chartA);
    const natalB = this.chartService.computeBirthChart(chartB);

    // Traditional Nadi derives from nakshatra groups; simplified three-fold:
    // nakshatra index % 3 -> 0=Adi, 1=Madhya, 2=Antya
    const nakIdxA = this.nakshatraIndex(natalA.moonNakshatra);
    const nakIdxB = this.nakshatraIndex(natalB.moonNakshatra);
    const nadiNames = ['Adi', 'Madhya', 'Antya'];
    const nadiA = nadiNames[nakIdxA % 3];
    const nadiB = nadiNames[nakIdxB % 3];
    const compatible = nadiA !== nadiB;

    return {
      nadiA,
      nadiB,
      compatible,
      reading: compatible
        ? `Nadi compatible (${nadiA} + ${nadiB}): traditionally favourable for marriage.`
        : `Same Nadi (${nadiA}): traditional Nadi dosha - specific puja/remedy may be advised; many modern astrologers also weigh Moon and star compatibility before concluding.`,
      method: 'Moon-nakshatra based (simplified traditional)',
    };
  }

  private nakshatraIndex(name: string): number {
    const list = ['Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra',
      'Punarvasu', 'Pushya', 'Ashlesha', 'Magha', 'Purva Phalguni', 'Uttara Phalguni',
      'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha', 'Mula',
      'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha',
      'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati'];
    const idx = list.indexOf(name);
    return idx === -1 ? 0 : idx;
  }
}