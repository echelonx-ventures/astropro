import { Injectable } from '@nestjs/common';
import { ChartService, NatalChartInput } from './chart.service';
import { turn } from './sky';
import { nadiOf, NADIS, SIGNS } from './tables';
import { NAKSHATRAS } from './ephemeris.service';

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
  /** Null if a time of birth is unknown */
  ascendantSign: string | null;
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
  method: 'Nakshatra of the Moon';
}

/** How two planets get on, by how many signs they are apart (0 to 6). */
const ASPECTS: { aspect: string; harmony: number }[] = [
  { aspect: 'conjunction', harmony: 5 },
  { aspect: 'neutral', harmony: 0 },
  { aspect: 'sextile', harmony: 3 },
  { aspect: 'square', harmony: -4 },
  { aspect: 'trine', harmony: 4 },
  { aspect: 'neutral', harmony: 0 },
  { aspect: 'opposition', harmony: -3 },
];

/** 0 to 6 signs: the nearest exact aspect of the two longitudes. */
const signsApart = (a: number, b: number) => Math.round(Math.min(turn(a - b), turn(b - a)) / 30);

/** The middle of two longitudes, the short way round. */
const middle = (a: number, b: number) => turn(turn(b - a) > 180 ? (a + b) / 2 + 180 : (a + b) / 2);

@Injectable()
export class RelationalService {
  constructor(private readonly chartService: ChartService) {}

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
        const { aspect, harmony } = ASPECTS[signsApart(pa.siderealLongitude, pb.siderealLongitude)];
        if (harmony === 0) continue;
        totalScore += harmony;
        maxScore += 5;
        aspects.push({ planetA: pa.name, planetB: pb.name, aspect, harmony, reading: this.aspectReading(pa.name, pb.name, harmony) });
      }
    }

    const harmonyScore = maxScore > 0
      ? Math.round(((totalScore + maxScore) / (2 * maxScore)) * 100)
      : 50;

    const moonA = planetsA.find(p => p.name === 'Moon')!;
    const moonB = planetsB.find(p => p.name === 'Moon')!;
    const moonSignDiff = signsApart(moonA.siderealLongitude, moonB.siderealLongitude);
    const emotionalBond = (ASPECTS[moonSignDiff].harmony + 5) * 10;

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
    if (diff === 6) return 'Complementary emotional styles - balanced give and take';
    if ([2, 4].includes(diff)) return 'Emotionally nourishing pair - mutual uplift';
    if (diff === 3) return 'Emotional friction points - requires conscious patience';
    return `${signA} and ${signB} moons: different rhythms, learnable with awareness`;
  }

  // ── Level 8: Composite chart (midpoint of two charts) ──────────────────────

  getComposite(chartA: NatalChartInput, chartB: NatalChartInput): CompositeChart {
    const natalA = this.chartService.computeBirthChart(chartA);
    const natalB = this.chartService.computeBirthChart(chartB);

    const compositePlanets = natalA.planets.map(({ name, siderealLongitude }, index) => {
      const longitude = middle(siderealLongitude, natalB.planets[index].siderealLongitude);
      return { name, longitude: Math.round(longitude * 1000) / 1000, sign: SIGNS[Math.floor(longitude / 30) % 12] };
    });
    const ascendant = natalA.ascendant === null || natalB.ascendant === null ? null : middle(natalA.ascendant, natalB.ascendant);

    return {
      ascendantSign: ascendant === null ? null : SIGNS[Math.floor(ascendant / 30) % 12],
      planets: compositePlanets,
      compositeThemes: this.compositeThemes(compositePlanets),
    };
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

    const [nadiA, nadiB] = [natalA, natalB].map((chart) => NADIS[nadiOf(NAKSHATRAS.findIndex(({ name }) => name === chart.moonNakshatra))]);
    const compatible = nadiA !== nadiB;

    return {
      nadiA,
      nadiB,
      compatible,
      reading: compatible
        ? `Nadi compatible (${nadiA} + ${nadiB}): traditionally favourable for marriage.`
        : `Same Nadi (${nadiA}): traditional Nadi dosha - specific puja/remedy may be advised; many modern astrologers also weigh Moon and star compatibility before concluding.`,
      method: 'Nakshatra of the Moon',
    };
  }
}
