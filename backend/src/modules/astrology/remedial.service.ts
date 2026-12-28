import { Injectable, BadRequestException } from '@nestjs/common';
import { clockOf, DayDto, PlaceDto, timeOf } from './birth';
import { ChartService, NatalChartInput } from './chart.service';
import { dateOf } from './sky';
import { GOOD_NAKSHATRAS, houseFrom, isTithiAvoided, SIGN_LORDS, SIGNS, WEEKDAY_LORDS, WEEKDAYS } from './tables';
import { VedicService } from './vedic.service';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface PrashnaResult {
  question: string;
  askedAt: string;
  ascendantSign: string;
  moonSign: string;
  moonNakshatra: string;
  verdict: 'favoured' | 'unfavoured' | 'neutral';
  significators: { planet: string; house: number; sign: string; note: string }[];
  advice: string[];
}

export interface Upaya {
  type: 'gemstone' | 'mantra' | 'danam' | 'puja' | 'lifestyle';
  recommendation: string;
  day: string;
  caution?: string;
}

export interface PlanetRemedy {
  planet: string;
  condition: string;
  severity: 'critical' | 'moderate' | 'minor';
  upayas: Upaya[];
}

export interface RemedialReport {
  chartSummary: { ascendant: string | null; moonSign: string; moonNakshatra: string };
  remedies: PlanetRemedy[];
  generalAdvice: string[];
}

export interface ChoghadiyaSlot {
  name: string;
  start: string; // HH:MM
  end: string;
  quality: 'auspicious' | 'neutral' | 'inauspicious';
}

export interface AdvancedMuhurtaResult {
  purpose: string;
  date: string;
  bestWindow: { start: string; end: string; choghadiya: string } | null;
  /** Empty where the Sun does not rise or set on that day */
  windows: ChoghadiyaSlot[];
  rahuKaal: { start: string; end: string } | null;
  tithi: string;
  nakshatra: string;
  weekday: string;
  weekdayLord: string;
  verdict: 'excellent' | 'good' | 'neutral' | 'avoid';
  reasons: string[];
}

/** The parts of the day in the order in which they follow each other, day after day. */
const CHOGHADIYAS: { name: string; quality: ChoghadiyaSlot['quality'] }[] = [
  { name: 'Udvega', quality: 'inauspicious' },
  { name: 'Chara', quality: 'neutral' },
  { name: 'Labha', quality: 'auspicious' },
  { name: 'Amrita', quality: 'auspicious' },
  { name: 'Kala', quality: 'inauspicious' },
  { name: 'Shubha', quality: 'auspicious' },
  { name: 'Roga', quality: 'inauspicious' },
];
/** From Sunday on. Each day has 8 parts and the next day starts with the part of its lord, 3 further on. */
const FIRST_CHOGHADIYA = [0, 3, 6, 2, 5, 1, 4];
/** Which eighth of the daylight belongs to Rahu, from Sunday on. */
const RAHU_KAAL = [8, 2, 7, 5, 6, 4, 3];

const GEMSTONES: Record<string, string> = {
  Sun: 'Ruby (Manik) - 5-7g gold ring, little finger',
  Moon: 'Pearl (Moti) - silver ring, little finger',
  Mars: 'Red Coral (Moonga) - gold/copper ring, ring finger',
  Mercury: 'Emerald (Panna) - gold ring, little finger',
  Jupiter: 'Yellow Sapphire (Pukhraj) - gold ring, index finger',
  Venus: 'Diamond/White Sapphire - gold ring, little finger',
  Saturn: 'Blue Sapphire (Neelam) - silver ring, middle finger',
  Rahu: 'Hessonite (Gomed) - silver ring, middle finger',
  Ketu: 'Cat\u2019s Eye (Lehsunia) - silver ring, pinky finger',
};

const MANTRAS: Record<string, string> = {
  Sun: 'Om Suryaya Namah (108x, sunrise)',
  Moon: 'Om Chandraya Namah (108x, evenings)',
  Mars: 'Om Angaraya Namah / Hanuman Chalisa (Tue, Thu)',
  Mercury: 'Om Budhaya Namah (108x, Wednesdays)',
  Jupiter: 'Om Gurave Namah / Guru Gayatri (Thu mornings)',
  Venus: 'Om Shukraya Namah / Lakshmi mantra (Fri evenings)',
  Saturn: 'Om Shanaischaraya Namah / Hanuman Chalisa (Sat evenings)',
  Rahu: 'Om Raahave Namah / Durga Saptashati (Fri)',
  Ketu: 'Om Ketave Namah / Ganapati mantra',
};

const DANA: Record<string, string> = {
  Sun: 'Donate wheat, jaggery, copper on Sundays',
  Moon: 'Donate rice, milk, white clothes on Mondays',
  Mars: 'Donate red lentils, coral, cloth on Tuesdays',
  Mercury: 'Donate green grams, green moong on Wednesdays',
  Jupiter: 'Donate turmeric, books, yellow items on Thursdays',
  Venus: 'Donate white sweets, curd, detergent on Fridays',
  Saturn: 'Donate black sesame, iron, mustard oil on Saturdays',
  Rahu: 'Donate black urad dal, blankets on Fridays',
  Ketu: 'Donate sesamum, multi-coloured cloth',
};

@Injectable()
export class RemedialService {
  constructor(
    private readonly chartService: ChartService,
    private readonly vedicService: VedicService,
  ) {}

  // ── Level 9: Prashna (horary) - answer from question moment ────────────────

  getPrashna(
    question: string,
    at: Date,
    place: PlaceDto,
  ): PrashnaResult {
    if (!question || question.trim().length < 3) {
      throw new BadRequestException('Question must be at least 3 characters');
    }

    if (Number.isNaN(at.getTime())) throw new BadRequestException('This date or time does not exist');
    const clock = clockOf(at, place.timeZone);
    const input: NatalChartInput = {
      latitude: place.latitude,
      longitude: place.longitude,
      timeZone: place.timeZone,
      year: clock.getUTCFullYear(),
      month: clock.getUTCMonth() + 1,
      day: clock.getUTCDate(),
      hour: clock.getUTCHours(),
      minute: clock.getUTCMinutes(),
    };
    const chart = this.chartService.computeBirthChart(input);

    // Prashna rules: 1st & 10th houses + Moon strength decide the answer.
    const moon = chart.planets.find(p => p.name === 'Moon')!;
    const moonStrength = chart.strengths.find(s => s.name === 'Moon')?.totalScore ?? 50;

    const ascendantSign = chart.ascendantSign!; // the time is known here
    const ascLord = SIGN_LORDS[ascendantSign];
    const tenthSign = SIGNS[(SIGNS.indexOf(ascendantSign) + 9) % 12];
    const tenthLord = SIGN_LORDS[tenthSign];

    const ascLordPlanet = chart.planets.find(p => p.name === ascLord);
    const tenthLordPlanet = chart.planets.find(p => p.name === tenthLord);

    // Score: Moon strength + benefic influence on 1/10 lords
    let score = moonStrength;
    const notes: string[] = [];
    if (ascLordPlanet && [1, 4, 7, 10].includes(ascLordPlanet.house)) {
      score += 10;
      notes.push(`${ascLord} (lagna lord) in kendra - foundation is stable`);
    }
    if (tenthLordPlanet && [1, 4, 7, 10].includes(tenthLordPlanet.house)) {
      score += 10;
      notes.push(`${tenthLord} (10th lord, outcome) strong - the matter can succeed`);
    }
    const jupiter = chart.planets.find(p => p.name === 'Jupiter');
    // Jupiter looks at the fifth, seventh and ninth house from itself.
    if (jupiter && [5, 7, 9].includes(houseFrom(moon.house - 1, jupiter.house - 1))) {
      score += 10;
      notes.push('Jupiter\'s benevolent aspect supports the question');
    }

    const verdict: PrashnaResult['verdict'] = score >= 70 ? 'favoured' : score <= 40 ? 'unfavoured' : 'neutral';

    return {
      question: question.trim(),
      askedAt: at.toISOString(),
      ascendantSign,
      moonSign: chart.moonSign,
      moonNakshatra: chart.moonNakshatra,
      verdict,
      significators: [
        { planet: 'Moon', house: moon.house, sign: moon.sign, note: `strength ${moonStrength}/100` },
        ascLordPlanet ? { planet: ascLord, house: ascLordPlanet.house, sign: ascLordPlanet.sign, note: 'lagna lord' } : null,
        tenthLordPlanet ? { planet: tenthLord, house: tenthLordPlanet.house, sign: tenthLordPlanet.sign, note: '10th lord (outcome)' } : null,
      ].filter(Boolean) as PrashnaResult['significators'],
      advice: [
        ...notes,
        verdict === 'favoured'
          ? 'Chart favours proceeding - begin within the next favorable window.'
          : verdict === 'unfavoured'
            ? 'Chart advises caution - reconsider timing or approach; do not force the matter now.'
            : 'Mixed indications - proceed only with preparation and fallback plans.',
        'Avoid asking the same question repeatedly; a Prashna is valid for one clear moment.',
      ],
    };
  }

  // ── Level 10: Upayas (remedial measures per planet) ────────────────────────

  getRemedialReport(input: NatalChartInput): RemedialReport {
    const chart = this.chartService.computeBirthChart(input);

    const remedies: PlanetRemedy[] = [];
    for (const strength of chart.strengths) {
      const planet = chart.planets.find(p => p.name === strength.name);
      if (!planet) continue;

      const issues: string[] = [];
      let severity: PlanetRemedy['severity'] = 'minor';

      if (strength.dignity === 'debilitated') { issues.push('Debilitated'); severity = 'critical'; }
      if (planet.isCombust) { issues.push('Combust'); severity = severity === 'critical' ? 'critical' : 'moderate'; }
      if (strength.totalScore < 30) { issues.push('Very low strength'); severity = 'critical'; }
      else if (strength.totalScore < 45) { issues.push('Below-average strength'); severity = 'moderate'; }
      if (planet.retrograde && severity === 'minor') issues.push('Retrograde (internalised expression)');

      if (issues.length === 0) continue; // no remedy needed

      remedies.push({
        planet: strength.name,
        condition: issues.join(', '),
        severity,
        upayas: this.buildUpayas(strength.name, severity),
      });
    }

    return {
      chartSummary: {
        ascendant: chart.ascendantSign,
        moonSign: chart.moonSign,
        moonNakshatra: chart.moonNakshatra,
      },
      remedies,
      generalAdvice: [
        'Gemstones should be worn only after confirming dasha and transit support with an astrologer.',
        'Mantra japa (108 repetitions) on the planet\'s weekday is the safest universal remedy.',
        'Charity (dana) on the planet\'s day neutralises roughly half the dosha; combined remedies work faster.',
      ],
    };
  }

  private buildUpayas(planet: string, severity: PlanetRemedy['severity']): Upaya[] {
    const weekday = this.weekdayForPlanet(planet);
    const upayas: Upaya[] = [
      { type: 'mantra', recommendation: MANTRAS[planet] ?? `Chant the beej mantra of ${planet} 108 times`, day: weekday },
    ];
    if (GEMSTONES[planet]) {
      upayas.push({
        type: 'gemstone',
        recommendation: GEMSTONES[planet],
        day: weekday,
        caution: severity === 'critical'
          ? 'Wear only after trial period (7 days) and astrologer confirmation'
          : 'Optional - confirm suitability first',
      });
    }
    if (DANA[planet]) {
      upayas.push({ type: 'danam', recommendation: DANA[planet], day: weekday });
    }
    if (planet === 'Saturn' || planet === 'Mars' || planet === 'Rahu') {
      upayas.push({
        type: 'lifestyle',
        recommendation: planet === 'Saturn'
          ? 'Serve the elderly and needy; avoid laziness and cut-offs in promises'
          : planet === 'Mars'
            ? 'Physical discipline (asana/exercise); channel anger into sport or service'
            : 'Avoid shortcuts and intoxicants; ground ambition with long-term planning',
        day: weekday,
      });
    }
    return upayas;
  }

  private weekdayForPlanet(planet: string): string {
    const map: Record<string, number> = {
      Sun: 0, Moon: 1, Mars: 2, Mercury: 3, Jupiter: 4, Venus: 5, Saturn: 6, Rahu: 5, Ketu: 2,
    };
    return WEEKDAYS[map[planet] ?? 0];
  }

  // ── Level 10: Advanced Muhurta (Choghadiya + Rahu Kaal + weekday lord) ─────

  getAdvancedMuhurta(purpose: string, day: DayDto): AdvancedMuhurtaResult {
    const panchang = this.vedicService.getPanchang(day);
    const { weekday, sunrise, sunset } = this.vedicService.daylight(day);
    const weekdayLord = WEEKDAY_LORDS[weekday];

    // Everything here is an eighth of the time from sunrise to sunset, so it differs by place and season.
    const isDayKnown = sunrise !== null && sunset !== null;
    const border = (part: number) => timeOf(dateOf(sunrise! + ((sunset! - sunrise!) * part) / 8), day.timeZone);
    const windows: ChoghadiyaSlot[] = Array.from({ length: isDayKnown ? 8 : 0 }, (_, part) => ({
      ...CHOGHADIYAS[(FIRST_CHOGHADIYA[weekday] + part) % 7],
      start: border(part),
      end: border(part + 1),
    }));
    const rahuPart = RAHU_KAAL[weekday] - 1;
    const rahuKaal = isDayKnown ? { start: border(rahuPart), end: border(rahuPart + 1) } : null;
    const best = windows.find(({ quality }, part) => quality === 'auspicious' && part !== rahuPart);

    const reasons: string[] = [];
    let score = 0;
    if (GOOD_NAKSHATRAS.includes(panchang.nakshatra.name)) {
      score += 2;
      reasons.push(`Auspicious nakshatra: ${panchang.nakshatra.name}`);
    } else {
      reasons.push(`Nakshatra ${panchang.nakshatra.name} is neutral for election`);
    }
    const tithi = `${panchang.tithi.paksha} ${panchang.tithi.name}`;
    if (isTithiAvoided(panchang.tithi.number) || panchang.karana.name === 'Vishti') {
      reasons.push(`Tithi ${tithi} with karana ${panchang.karana.name} is traditionally avoided for new ventures`);
    } else {
      score += 1;
      reasons.push(`Tithi ${tithi} is workable; karana ${panchang.karana.name}`);
    }
    if (['Moon', 'Mercury', 'Jupiter', 'Venus'].includes(weekdayLord)) {
      score += 1;
      reasons.push(`Weekday lord ${weekdayLord} is gentle and supports new beginnings`);
    }
    if (best) {
      score += 2;
      reasons.push(`Best Choghadiya window available: ${best.start}-${best.end} (${best.name})`);
    } else {
      reasons.push('No clean auspicious window today - consider another date');
    }
    if (rahuKaal) reasons.push(`Rahu Kaal ${rahuKaal.start}-${rahuKaal.end} must be avoided`);

    return {
      purpose,
      date: panchang.date,
      bestWindow: best ? { start: best.start, end: best.end, choghadiya: best.name } : null,
      windows,
      rahuKaal,
      tithi,
      nakshatra: panchang.nakshatra.name,
      weekday: WEEKDAYS[weekday],
      weekdayLord,
      verdict: score >= 5 ? 'excellent' : score >= 3 ? 'good' : score >= 2 ? 'neutral' : 'avoid',
      reasons,
    };
  }
}
