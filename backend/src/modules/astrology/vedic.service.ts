import { Injectable } from '@nestjs/common';
import { AstrologyConfigService } from './astrology-config.service';
import { BirthDto, clockOf, dayOf, DayDto, startOfDay, timeOf } from './birth';
import { ChartService } from './chart.service';
import { EphemerisService, NakshatraInfo } from './ephemeris.service';
import { ashtakoota, Koota, MoonPlace } from './matching';
import { dateOf, julianDay, nextMultiple, nextRiseOrSet, turn } from './sky';
import { GOOD_NAKSHATRAS, houseFrom, isTithiAvoided, karanaName, SIGNS, tithiName, WEEKDAYS, YOGAS } from './tables';

const SUN = 0;
const MOON = 1;

// ── Types ────────────────────────────────────────────────────────────────────

/** What rules at sunrise, as in a printed panchang, and until when. */
export interface PanchangResult {
  date: string;
  timeZone: string;
  tithi: { name: string; number: number; paksha: 'Shukla' | 'Krishna'; endsAt: Date };
  nakshatra: NakshatraInfo & { endsAt: Date };
  yoga: { name: string; endsAt: Date };
  karana: { name: string; endsAt: Date };
  var: { name: string }; // weekday
  /** On the clock there, such as 05:58. Null if it does not happen on that day. */
  sunrise: string | null;
  sunset: string | null;
  moonrise: string | null;
  moonset: string | null;
}

/** From sunrise to sunset. */
export interface Daylight {
  /** 0 is Sunday */
  weekday: number;
  sunrise: number | null;
  sunset: number | null;
}

export interface MangalDoshaResult {
  hasDosha: boolean;
  severity: 'none' | 'mild' | 'moderate' | 'severe';
  reason: string;
  remedialSuggestions: string[];
}

export interface CompatibilityResult {
  totalPoints: number; // out of 36
  maxPoints: number;
  percentage: number;
  breakdown: {
    koota: string;
    maxPoints: number;
    earnedPoints: number;
    description: string;
  }[];
  overall: 'excellent' | 'good' | 'average' | 'poor';
  mangalDoshaMatch: boolean; // both have it or none has
  /** The Moon changed its sign or nakshatra on a day of birth whose time is unknown, so the points may differ */
  isUncertain: boolean;
}

export interface MuhurtaResult {
  name: string;
  purpose: string;
  date: string;
  time: string;
  duration: number; // minutes
  quality: 'auspicious' | 'neutral' | 'inauspicious';
  reasons: string[];
  /** Number of windows evaluated (config: muhurtaWindows) */
  windowsEvaluated: number;
}

const ordinal = (number: number) => `${number}${{ 1: 'st', 2: 'nd', 3: 'rd' }[number] ?? 'th'}`;

@Injectable()
export class VedicService {
  constructor(
    private readonly ephemeris: EphemerisService,
    private readonly chartService: ChartService,
    private readonly config: AstrologyConfigService,
  ) {}

  // ── Panchang ──────────────────────────────────────────────────────────────

  private moon = (jd: number) => this.ephemeris.siderealLongitude(jd, MOON);
  /** How far the Moon is ahead of the Sun: 12 degrees are one tithi, 6 one karana. */
  private lead = (jd: number) => turn(this.moon(jd) - this.ephemeris.siderealLongitude(jd, SUN));
  private sum = (jd: number) => turn(this.moon(jd) + this.ephemeris.siderealLongitude(jd, SUN));

  daylight(day: DayDto): Daylight {
    const sunrise = nextRiseOrSet(julianDay(startOfDay(day)), 'Sun', 'rise', day);
    return {
      weekday: new Date(Date.UTC(day.year, day.month - 1, day.day)).getUTCDay(),
      sunrise,
      sunset: sunrise === null ? null : nextRiseOrSet(sunrise, 'Sun', 'set', day),
    };
  }

  tithiAt(jd: number): number {
    return Math.floor(this.lead(jd) / 12) + 1;
  }

  karanaAt(jd: number): string {
    return karanaName(Math.floor(this.lead(jd) / 6));
  }

  getPanchang(day: DayDto): PanchangResult {
    const { timeZone } = day;
    const start = julianDay(startOfDay(day));
    const { weekday, sunrise, sunset } = this.daylight(day);
    const at = sunrise ?? start + 0.25;
    const date = `${day.year}-${String(day.month).padStart(2, '0')}-${String(day.day).padStart(2, '0')}`;
    const clock = (jd: number | null) => (jd !== null && dayOf(dateOf(jd), timeZone) === date ? timeOf(dateOf(jd), timeZone) : null);
    const ends = (step: number, angle: (jd: number) => number) => dateOf(nextMultiple(at, step, angle));

    const tithi = this.tithiAt(at);
    return {
      date,
      timeZone,
      tithi: { name: tithiName(tithi), number: tithi, paksha: tithi <= 15 ? 'Shukla' : 'Krishna', endsAt: ends(12, this.lead) },
      nakshatra: { ...this.ephemeris.getNakshatra(this.moon(at)), endsAt: ends(360 / 27, this.moon) },
      yoga: { name: YOGAS[Math.min(Math.floor(this.sum(at) / (360 / 27)), 26)], endsAt: ends(360 / 27, this.sum) },
      karana: { name: this.karanaAt(at), endsAt: ends(6, this.lead) },
      var: { name: WEEKDAYS[weekday] },
      sunrise: clock(sunrise),
      sunset: clock(sunset),
      moonrise: clock(nextRiseOrSet(start, 'Moon', 'rise', day)),
      moonset: clock(nextRiseOrSet(start, 'Moon', 'set', day)),
    };
  }

  // ── Mangal Dosha ─────────────────────────────────────────────────────────

  checkMangalDosha(input: BirthDto): MangalDoshaResult {
    const chart = this.chartService.computeBirthChart(input);
    const mars = chart.planets.find((planet) => planet.name === 'Mars')!;
    const from = chart.birth.isTimeKnown ? 'Ascendant' : 'Moon (the time of birth is unknown)';
    if (![1, 2, 4, 7, 8, 12].includes(mars.house)) {
      return { hasDosha: false, severity: 'none', reason: `Mars is not in 1, 2, 4, 7, 8, or 12 from ${from}`, remedialSuggestions: [] };
    }

    const isJupiterLooking = chart.aspects.some((aspect) => aspect.from === 'Jupiter' && aspect.to === 'Mars');
    const severity = isJupiterLooking || [2, 12].includes(mars.house) ? 'mild' : [1, 7].includes(mars.house) ? 'severe' : 'moderate';
    return {
      hasDosha: true,
      severity,
      reason: `Mars in ${ordinal(mars.house)} house from ${from}${isJupiterLooking ? ', but Jupiter aspects Mars (cancellation)' : ''}`,
      remedialSuggestions: [
        ...(isJupiterLooking ? ["Dosha may be cancelled by Jupiter's aspect"] : []),
        'Wear Red Coral (Moonga) gemstone after consultation with astrologer',
        'Perform Mangal Shanti Puja',
        'Chant Hanuman Chalisa daily',
        'Mangal mantras: "Om Angaraya Namah"',
      ],
    };
  }

  // ── Compatibility (Ashtakoota Guna Milan) ────────────────────────────────

  computeCompatibility(groomInput: BirthDto, brideInput: BirthDto): CompatibilityResult {
    const charts = [groomInput, brideInput].map((input) => this.chartService.computeBirthChart(input));
    const [groom, bride] = charts.map((chart): MoonPlace => {
      const { siderealLongitude: longitude, sign } = chart.planets.find((planet) => planet.name === 'Moon')!;
      return { longitude, sign: SIGNS.indexOf(sign), nakshatra: this.ephemeris.getNakshatra(longitude).index };
    });
    const breakdown: Koota[] = ashtakoota(groom, bride);
    const totalPoints = breakdown.reduce((sum, { earnedPoints }) => sum + earnedPoints, 0);
    const [first, second] = [groomInput, brideInput].map((input) => this.checkMangalDosha(input).hasDosha);
    return {
      totalPoints,
      maxPoints: 36,
      percentage: Math.round((totalPoints / 36) * 100),
      breakdown,
      // Fewer than 18 of the 36 points is the usual limit.
      overall: totalPoints > 32 ? 'excellent' : totalPoints >= 25 ? 'good' : totalPoints >= 18 ? 'average' : 'poor',
      mangalDoshaMatch: first === second,
      isUncertain: charts.some((chart) => chart.isMoonSignUncertain || chart.isMoonNakshatraUncertain),
    };
  }

  // ── Muhurta (auspicious timing) ──────────────────────────────────────────

  /** Looks at several moments between sunrise and sunset (setting: muhurtaWindows) and returns the best. */
  findMuhurta(purpose: string, day: DayDto): MuhurtaResult {
    const windows = this.config.get('muhurtaWindows');
    const start = julianDay(startOfDay(day));
    const { sunrise, sunset } = this.daylight(day);
    const [from, to] = sunrise !== null && sunset !== null ? [sunrise, sunset] : [start, start + 1];

    let best: MuhurtaResult | undefined;
    const rank = { auspicious: 2, neutral: 1, inauspicious: 0 };
    for (let window = 0; window < windows; window++) {
      const jd = from + ((to - from) * window) / windows;
      const { name } = this.ephemeris.getNakshatra(this.moon(jd));
      const tithi = this.tithiAt(jd);
      const isVishti = this.karanaAt(jd) === 'Vishti';
      const isGood = GOOD_NAKSHATRAS.includes(name);
      const isAvoided = isTithiAvoided(tithi) || isVishti;
      const quality = isAvoided ? 'inauspicious' : isGood ? 'auspicious' : 'neutral';
      if (best && rank[quality] <= rank[best.quality]) continue;
      const clock = clockOf(dateOf(jd), day.timeZone).toISOString();
      best = {
        name: `${purpose} Muhurta`,
        purpose,
        date: clock.slice(0, 10),
        time: clock.slice(11, 16),
        duration: 48, // one muhurta
        quality,
        reasons: [
          `Moon in ${name} nakshatra - ${isGood ? `favorable for ${purpose}` : 'neutral timing'}`,
          `${tithi <= 15 ? 'Shukla' : 'Krishna'} ${tithiName(tithi)} - ${isTithiAvoided(tithi) ? 'avoid for new beginnings' : 'acceptable'}`,
          ...(isVishti ? ['Karana Vishti (Bhadra) - avoid for new beginnings'] : []),
        ],
        windowsEvaluated: windows,
      };
    }
    return best!;
  }
}
