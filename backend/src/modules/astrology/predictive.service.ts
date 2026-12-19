import { Injectable, BadRequestException } from '@nestjs/common';
import { EphemerisService, PlanetPosition } from './ephemeris.service';
import { ChartService, BirthChartResult, ChartPlanet, NatalChartInput } from './chart.service';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PlanetTransit {
  planet: string;
  transitSign: string;
  natalHouse: number; // house it occupies from natal Ascendant
  fromNatalMoon: number; // house from natal Moon
  retrograde: boolean;
  effects: string[];
}

export interface GocharResult {
  asOf: string;
  natalMoonSign: string;
  transits: PlanetTransit[];
  moonTransit: { sign: string; nakshatra: string; natalHouse: number };
  overallInterpretation: string;
  favorableTransits: number;
  challengingTransits: number;
}

export interface SadeSatiResult {
  active: boolean;
  phase: 'pre' | 'rising' | 'peak' | 'descending' | 'post';
  severity: 'none' | 'mild' | 'moderate' | 'severe';
  saturnSign: string;
  natalMoonSign: string;
  affectedAreas: string[];
  remedies: string[];
  description: string;
}

export interface PlanetaryReturn {
  planet: string;
  periodYears: number;
  active: boolean;
  yearsSinceLastReturn: number;
  nextReturnApprox: string;
  significance: string;
}

export interface DoubleTransitResult {
  jupiterSign: string;
  saturnSign: string;
  jupiterHouseFromMoon: number;
  saturnHouseFromMoon: number;
  combination: string;
  interpretation: string;
  favorable: boolean;
}

export interface CharaDashaPeriod {
  mahadasha: string; // sign ruler running the period
  sign: string;
  startDate: Date;
  endDate: Date;
  years: number;
}

export interface CharaDashaResult {
  system: 'Chara Dasha (sign-based, Moon 1st sign)';
  currentPeriod: CharaDashaPeriod | null;
  periods: CharaDashaPeriod[];
}

const SIGNS = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
               'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'];

const SIGN_LORDS: Record<string, string> = {
  Mesha: 'Mars', Vrishabha: 'Venus', Mithuna: 'Mercury', Karka: 'Moon',
  Simha: 'Sun', Kanya: 'Mercury', Tula: 'Venus', Vrishchika: 'Mars',
  Dhanu: 'Jupiter', Makara: 'Saturn', Kumbha: 'Saturn', Meena: 'Jupiter',
};

// Chara dasha sign durations (years) starting from the Moon's own sign
const CHARA_DASHA_YEARS: Record<string, number> = {
  Mesha: 1, Vrishabha: 2, Mithuna: 3, Karka: 4, Simha: 5, Kanya: 6,
  Tula: 7, Vrishchika: 8, Dhanu: 9, Makara: 10, Kumbha: 11, Meena: 12,
};

// Return periods (sidereal years)
const RETURN_PERIODS: Record<string, number> = {
  Moon: 27.322, Sun: 365.2422 / 12.3685, // solar return ≈ 1 year
  Mars: 1.8808, Mercury: 0.4983, Jupiter: 11.862, Venus: 0.8453, Saturn: 29.461,
};

const KENDRA = [1, 4, 7, 10];
const TRIKONA = [1, 5, 9];
const DUSTHANA = [6, 8, 12];
const MALEFICS = ['Sun', 'Mars', 'Saturn'];
const BENEFICS = ['Jupiter', 'Venus', 'Mercury', 'Waxing Moon'];

@Injectable()
export class PredictiveService {
  constructor(
    private readonly ephemeris: EphemerisService,
    private readonly chartService: ChartService,
  ) {}

  private signIndexOf(name: string): number {
    const idx = SIGNS.indexOf(name);
    if (idx === -1) throw new BadRequestException(`Unknown sign: ${name}`);
    return idx;
  }

  private houseFrom(signIdx: number, refIdx: number): number {
    return ((signIdx - refIdx + 12) % 12) + 1;
  }

  private currentEphemeris(input: NatalChartInput, at?: Date) {
    const d = at ?? new Date();
    return this.ephemeris.computeFullEphemeris(
      d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), input.geo,
    );
  }

  // ── Level 6: Gochar (Transit) readings ─────────────────────────────────────

  getGochar(input: NatalChartInput, at?: Date): GocharResult {
    const natal = this.chartService.computeBirthChart(input);
    const eph = this.currentEphemeris(input, at);
    const ascIdx = this.signIndexOf(natal.ascendantSign);
    const moonIdx = this.signIndexOf(natal.moonSign);

    const transitNames = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn', 'Rahu', 'Ketu'];
    const transits: PlanetTransit[] = [];

    for (const name of transitNames) {
      const p = name === 'Rahu'
        ? eph.planets.find(x => x.name === 'Rahu')
        : eph.planets.find(x => x.name === name);
      if (!p) continue;
      const signIdx = this.ephemeris.getSignIndex(p.siderealLongitude);
      const natalHouse = this.houseFrom(signIdx, ascIdx);
      const fromMoon = this.houseFrom(signIdx, moonIdx);
      transits.push({
        planet: name,
        transitSign: SIGNS[signIdx],
        natalHouse,
        fromNatalMoon: fromMoon,
        retrograde: p.speed < 0,
        effects: this.transitEffects(name, natalHouse, fromMoon, p.speed < 0),
      });
    }

    const moonP = eph.planets.find(p => p.name === 'Moon')!;
    const moonSignIdx = this.ephemeris.getSignIndex(moonP.siderealLongitude);
    const moonNak = this.ephemeris.getNakshatra(moonP.siderealLongitude);

    const favorableTransits = transits.filter(t =>
      t.planet === 'Jupiter' && (KENDRA.includes(t.fromNatalMoon) || TRIKONA.includes(t.fromNatalMoon))).length;
    const challengingTransits = transits.filter(t =>
      (t.planet === 'Saturn' && DUSTHANA.includes(t.fromNatalMoon)) ||
      (t.planet === 'Rahu' && [6, 8, 12].includes(t.natalHouse))).length;

    return {
      asOf: (at ?? new Date()).toISOString().split('T')[0],
      natalMoonSign: natal.moonSign,
      transits,
      moonTransit: {
        sign: SIGNS[moonSignIdx],
        nakshatra: moonNak.name,
        natalHouse: this.houseFrom(moonSignIdx, moonIdx),
      },
      overallInterpretation: this.gocharOverall(favorableTransits, challengingTransits),
      favorableTransits,
      challengingTransits,
    };
  }

  private transitEffects(planet: string, natalHouse: number, fromMoon: number, retrograde: boolean): string[] {
    const effects: string[] = [];
    if (planet === 'Jupiter') {
      if (KENDRA.includes(fromMoon)) effects.push('Jupiter in kendra from Moon: expansion, opportunity, growth');
      else if (TRIKONA.includes(fromMoon)) effects.push('Jupiter in trikona from Moon: fortune and wisdom flow');
      else effects.push('Jupiter transit neutral: steady guidance');
    }
    if (planet === 'Saturn') {
      if ([12, 1, 2].includes(fromMoon)) effects.push('Saturn near natal Moon: heavy emotional period, discipline demanded');
      else if (DUSTHANA.includes(fromMoon)) effects.push('Saturn in dusthana from Moon: delays, friction, karmic review');
      else effects.push('Saturn in supportive house: hard work rewarded');
    }
    if (planet === 'Rahu') {
      if ([6, 8, 12].includes(natalHouse)) effects.push('Rahu over dusthana: unexpected events, avoid risk');
      else effects.push('Rahu transit: ambition surges, stay grounded');
    }
    if (planet === 'Ketu') {
      effects.push('Ketu transit: detachment, spiritual turn, let go');
    }
    if (planet === 'Mars' && [1, 4, 8, 12].includes(natalHouse)) {
      effects.push('Mars over angular/dusthana house: drive high, temper conflicts');
    }
    if (retrograde) effects.push('Retrograde: review rather than initiate');
    return effects;
  }

  private gocharOverall(favorable: number, challenging: number): string {
    if (favorable > challenging + 1) return 'Predominantly supportive transits - act on opportunities.';
    if (challenging > favorable + 1) return 'Challenging transits dominate - consolidate, avoid major risk.';
    return 'Mixed transits - balance initiative with patience.';
  }

  // ── Level 7: Sade Sati (Saturn over natal Moon) ────────────────────────────

  checkSadeSati(input: NatalChartInput, at?: Date): SadeSatiResult {
    const natal = this.chartService.computeBirthChart(input);
    const eph = this.currentEphemeris(input, at);
    const saturn = eph.planets.find(p => p.name === 'Saturn')!;
    const moonIdx = this.signIndexOf(natal.moonSign);
    const saturnIdx = this.ephemeris.getSignIndex(saturn.siderealLongitude);
    const offset = (saturnIdx - moonIdx + 12) % 12; // 11 = pre, 0 = on Moon, 1 = past

    // Phase 1: Saturn 12th from Moon (rising), Phase 2: on Moon (peak), Phase 3: 2nd (descending)
    let active = false;
    let phase: SadeSatiResult['phase'] = 'post';
    if (offset === 11) { active = true; phase = 'rising'; }
    else if (offset === 0) { active = true; phase = 'peak'; }
    else if (offset === 1) { active = true; phase = 'descending'; }
    else if (offset === 10) { phase = 'pre'; }

    const saturnStrength = natal.strengths.find(s => s.name === 'Saturn')?.totalScore ?? 50;
    let severity: SadeSatiResult['severity'] = 'none';
    if (active) {
      if (phase === 'peak') severity = saturnStrength < 40 ? 'severe' : 'moderate';
      else severity = 'mild';
    }

    const affectedAreas = active
      ? (phase === 'peak'
        ? ['Career', 'Health', 'Emotional wellbeing', 'Finances', 'Home life']
        : phase === 'rising' ? ['Career', 'Responsibilities'] : ['Release from past burdens', 'Emotional closure'])
      : [];

    return {
      active,
      phase,
      severity,
      saturnSign: SIGNS[saturnIdx],
      natalMoonSign: natal.moonSign,
      affectedAreas,
      remedies: active ? [
        'Serve elders and the working class regularly',
        'Donate black sesame, iron or blue cloth on Saturdays',
        'Chant Shani mantra "Om Shanaischaraya Namah" 108 times on Saturdays',
        'Maintain honesty and punctuality - the core lesson of Sade Sati',
      ] : [],
      description: active
        ? `Sade Sati is ${phase} phase: Saturn transits ${SIGNS[saturnIdx]} against natal Moon in ${natal.moonSign}.`
        : 'Sade Sati is not currently active.',
    };
  }

  // ── Level 7: Planetary returns ─────────────────────────────────────────────

  getPlanetaryReturns(input: NatalChartInput, at?: Date): PlanetaryReturn[] {
    const natal = this.chartService.computeBirthChart(input);
    const now = at ?? new Date();
    const birth = new Date(input.year, input.month - 1, input.day, input.hour, input.minute ?? 0);
    const elapsedYears = (now.getTime() - birth.getTime()) / (365.25 * 24 * 3600 * 1000);

    return Object.entries(RETURN_PERIODS).map(([planet, period]) => {
      const cycles = elapsedYears / period;
      const sinceReturn = (cycles - Math.floor(cycles)) * period;
      const active = sinceReturn < period * 0.05; // within ~5% of cycle = near exact return
      return {
        planet,
        periodYears: Math.round(period * 1000) / 1000,
        active,
        yearsSinceLastReturn: Math.round(sinceReturn * 100) / 100,
        nextReturnApprox: new Date(now.getTime() + (period - sinceReturn) * 365.25 * 24 * 3600 * 1000)
          .toISOString().split('T')[0],
        significance: this.returnSignificance(planet, sinceReturn, period),
      };
    });
  }

  private returnSignificance(planet: string, since: number, period: number): string {
    const progress = since / period;
    const base = `${planet} return`;
    if (planet === 'Saturn') {
      if (progress < 0.1) return 'Saturn Return: first maturity checkpoint - structure your adult life';
      if (progress < 0.8) return 'Second Saturn cycle: refine commitments made at ~29.5';
      return 'Third Saturn cycle: mastery of responsibility, mentor role';
    }
    if (planet === 'Jupiter') return 'Jupiter Return (~12 yrs): expansion cycle - dharma and growth themes';
    if (planet === 'Moon') return 'Lunar Return (~27.3 days): emotional reset each month';
    if (planet === 'Mars') return 'Mars Return (~23 months): energy and drive renewal (used in KP/Muhurta)';
    return `${base}: renewal of ${planet}'s house themes`;
  }

  // ── Level 7: Double Transit (Jupiter + Saturn) ─────────────────────────────

  checkDoubleTransit(input: NatalChartInput, at?: Date): DoubleTransitResult {
    const natal = this.chartService.computeBirthChart(input);
    const eph = this.currentEphemeris(input, at);
    const moonIdx = this.signIndexOf(natal.moonSign);
    const jupiter = eph.planets.find(p => p.name === 'Jupiter')!;
    const saturn = eph.planets.find(p => p.name === 'Saturn')!;

    const jIdx = this.ephemeris.getSignIndex(jupiter.siderealLongitude);
    const sIdx = this.ephemeris.getSignIndex(saturn.siderealLongitude);
    const jHouse = this.houseFrom(jIdx, moonIdx);
    const sHouse = this.houseFrom(sIdx, moonIdx);

    let favorable = false;
    let combination = '';
    if (KENDRA.includes(jHouse) && KENDRA.includes(sHouse)) {
      combination = 'Both in kendra from Moon'; favorable = true;
    } else if (KENDRA.includes(jHouse) && TRIKONA.includes(sHouse)) {
      combination = 'Jupiter kendra, Saturn trikona'; favorable = true;
    } else if (TRIKONA.includes(jHouse) && KENDRA.includes(sHouse)) {
      combination = 'Jupiter trikona, Saturn kendra'; favorable = true;
    } else if (DUSTHANA.includes(jHouse) && DUSTHANA.includes(sHouse)) {
      combination = 'Both in dusthana from Moon';
    } else {
      combination = 'Mixed positions';
    }

    return {
      jupiterSign: SIGNS[jIdx],
      saturnSign: SIGNS[sIdx],
      jupiterHouseFromMoon: jHouse,
      saturnHouseFromMoon: sHouse,
      combination,
      favorable,
      interpretation: favorable
        ? 'Supportive double transit window - favourable for new beginnings, growth and recognition.'
        : combination === 'Both in dusthana from Moon'
          ? 'Demands patience; use this period for groundwork and inner work rather than launches.'
          : 'Neutral double transit - progress depends on personal effort and dasha support.',
    };
  }

  // ── Level 11: Chara Dasha (sign-based, Moon-first system) ──────────────────

  getCharaDasha(input: NatalChartInput, at?: Date): CharaDashaResult {
    const natal = this.chartService.computeBirthChart(input);
    const moonIdx = this.signIndexOf(natal.moonSign);
    const birth = new Date(input.year, input.month - 1, input.day, input.hour, input.minute ?? 0);

    const periods: CharaDashaPeriod[] = [];
    let cursor = new Date(birth);
    for (let i = 0; i < 12; i++) {
      const signIdx = (moonIdx + i) % 12; // Moon's own sign first, then forward
      const years = CHARA_DASHA_YEARS[SIGNS[signIdx]];
      const end = new Date(cursor);
      end.setDate(end.getDate() + Math.round(years * 365.25));
      periods.push({
        mahadasha: SIGN_LORDS[SIGNS[signIdx]],
        sign: SIGNS[signIdx],
        startDate: new Date(cursor),
        endDate: end,
        years,
      });
      cursor = end;
    }

    const now = at ?? new Date();
    const currentPeriod = periods.find(p => now >= p.startDate && now < p.endDate) ?? null;

    return {
      system: 'Chara Dasha (sign-based, Moon 1st sign)',
      currentPeriod,
      periods,
    };
  }
}