import { Injectable, BadRequestException } from '@nestjs/common';
import { EphemerisService, GeoPosition } from './ephemeris.service';
import { ChartService, ChartPlanet, NatalChartInput } from './chart.service';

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
  chartSummary: { ascendant: string; moonSign: string; moonNakshatra: string };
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
  windows: ChoghadiyaSlot[];
  rahuKaal: { start: string; end: string };
  tithi: string;
  nakshatra: string;
  weekday: string;
  weekdayLord: string;
  verdict: 'excellent' | 'good' | 'neutral' | 'avoid';
  reasons: string[];
}

const SIGNS = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
               'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'];

const SIGN_LORDS: Record<string, string> = {
  Mesha: 'Mars', Vrishabha: 'Venus', Mithuna: 'Mercury', Karka: 'Moon',
  Simha: 'Sun', Kanya: 'Mercury', Tula: 'Venus', Vrishchika: 'Mars',
  Dhanu: 'Jupiter', Makara: 'Saturn', Kumbha: 'Saturn', Meena: 'Jupiter',
};

const WEEKDAY_LORDS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];
const WEEKDAY_NAMES = ['Ravivara', 'Somavara', 'Mangalavara', 'Budhavara', 'Guruvara', 'Shukravara', 'Shanivara'];

// Choghadiya order (day 8 slots from sunrise, night 8 from sunset) - classic sequence
const CHOGHADIA_ORDER = ['Rahu', 'Shubha', 'Chara', 'Shubha', 'Visha', 'Roga', 'Udvega', 'Shubha'];
const CHOGHADIA_QUALITY: Record<string, 'auspicious' | 'neutral' | 'inauspicious'> = {
  Shubha: 'auspicious', Amrita: 'auspicious', Char: 'auspicious',
  Rahu: 'inauspicious', Visha: 'inauspicious', Roga: 'inauspicious', Udvega: 'inauspicious',
};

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
    private readonly ephemeris: EphemerisService,
    private readonly chartService: ChartService,
  ) {}

  // ── Level 9: Prashna (horary) - answer from question moment ────────────────

  getPrashna(
    question: string,
    at: Date,
    geo: GeoPosition = { latitude: 28.6139, longitude: 77.209 },
  ): PrashnaResult {
    if (!question || question.trim().length < 3) {
      throw new BadRequestException('Question must be at least 3 characters');
    }

    const input: NatalChartInput = {
      year: at.getFullYear(),
      month: at.getMonth() + 1,
      day: at.getDate(),
      hour: at.getHours(),
      minute: at.getMinutes(),
      geo,
    };
    const chart = this.chartService.computeBirthChart(input);

    // Prashna rules: 1st & 10th houses + Moon strength decide the answer.
    const moon = chart.planets.find(p => p.name === 'Moon')!;
    const moonStrength = chart.strengths.find(s => s.name === 'Moon')?.totalScore ?? 50;

    const ascLord = SIGN_LORDS[chart.ascendantSign];
    const tenthSign = SIGNS[(this.signIndexOf(chart.ascendantSign) + 9) % 12];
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
    if (jupiter && [5, 7, 9].some(h => ((jupiter.house - 1 + 12) % 12 + 1) === h)) {
      // Jupiter aspecting check simplified: jupiter in 5/9 relative to moon
      const fromMoon = ((jupiter.house - moon.house + 12) % 12) + 1;
      if ([5, 9].includes(fromMoon)) {
        score += 10;
        notes.push('Jupiter\'s benevolent aspect supports the question');
      }
    }

    const verdict: PrashnaResult['verdict'] = score >= 70 ? 'favoured' : score <= 40 ? 'unfavoured' : 'neutral';

    return {
      question: question.trim(),
      askedAt: at.toISOString(),
      ascendantSign: chart.ascendantSign,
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
    return WEEKDAY_NAMES[map[planet] ?? 0];
  }

  // ── Level 10: Advanced Muhurta (Choghadiya + Rahu Kaal + weekday lord) ─────

  getAdvancedMuhurta(
    purpose: string,
    year: number, month: number, day: number,
    geo: GeoPosition = { latitude: 28.6139, longitude: 77.209 },
  ): AdvancedMuhurtaResult {
    const date = new Date(year, month - 1, day);
    const weekday = date.getDay(); // 0=Sun
    const weekdayLord = WEEKDAY_LORDS[weekday];

    // Sunrise/sunset approximation (same convention as VedicService panchang)
    const solarNoon = 12 - geo.longitude / 15 + 5.5 - 5.5; // UTC hours ~ local noon
    const sunriseHour = ((12 - geo.longitude / 15) % 24 + 24) % 24;
    const dayLength = 12; // simplified: 12h day, 12h night
    const sunsetHour = (sunriseHour + dayLength) % 24;

    // Day = 8 Choghadiya slots of 96 min each (12h/8 = 1.5h)
    const slots: ChoghadiyaSlot[] = [];
    const slotMinutes = (dayLength * 60) / 8;
    for (let i = 0; i < 8; i++) {
      const startH = sunriseHour + (i * slotMinutes) / 60;
      const name = CHOGHADIA_ORDER[(weekday + i) % CHOGHADIA_ORDER.length];
      slots.push({
        name,
        start: this.fmtHour(startH),
        end: this.fmtHour(startH + slotMinutes / 60),
        quality: CHOGHADIA_QUALITY[name] ?? 'neutral',
      });
    }

    // Rahu Kaal: weekday-specific 8th-part-of-daytime block (classic table)
    // Order of Rahu kaal segment per weekday: Sun=8th, Mon=2nd, Tue=7th, Wed=5th, Thu=6th, Fri=4th, Sat=3rd
    const rahuSegment: Record<number, number> = { 0: 7, 1: 1, 2: 6, 3: 4, 4: 5, 5: 3, 6: 2 }; // 0-based segment
    const segIdx = rahuSegment[weekday] ?? 0;
    const segLen = (dayLength * 60) / 8;
    const rahuStart = sunriseHour + (segIdx * segLen) / 60;

    // Panchang for tithi/nakshatra
    const panchang = this.getPanchangForMuhurta(year, month, day);

    // Best window: first auspicious Choghadiya slot that is not Rahu Kaal
    const rahuStartH = rahuStart;
    const rahuEndH = rahuStart + segLen / 60;
    let bestWindow: AdvancedMuhurtaResult['bestWindow'] = null;
    for (const s of slots) {
      if (s.quality !== 'auspicious') continue;
      const sStart = this.parseHour(s.start);
      const sEnd = this.parseHour(s.end);
      const overlapsRahu = sStart < rahuEndH && sEnd > rahuStartH;
      if (!overlapsRahu) {
        bestWindow = { start: s.start, end: s.end, choghadiya: s.name };
        break;
      }
    }

    // Verdict scoring
    const reasons: string[] = [];
    let score = 0;

    const nakshatraGood = ['Ashwini', 'Mrigashira', 'Punarvasu', 'Pushya', 'Hasta',
      'Swati', 'Anuradha', 'Shravana', 'Shatabhisha', 'Uttara Bhadrapada', 'Revati'];
    if (nakshatraGood.includes(panchang.nakshatra.name)) {
      score += 2;
      reasons.push(`Auspicious nakshatra: ${panchang.nakshatra.name}`);
    } else {
      reasons.push(`Nakshatra ${panchang.nakshatra.name} is neutral for election`);
    }

    if (panchang.tithi.number !== 15 && panchang.tithi.number !== 14 && panchang.karana.name !== 'Vishti' && panchang.karana.name !== 'Kimstughna') {
      score += 1;
      reasons.push(`Tithi ${panchang.tithi.name} (${panchang.tithi.paksha}) is workable; Karana ${panchang.karana.name}`);
    } else {
      reasons.push('Tithi/Karana is traditionally avoided for new ventures (Purnima/Amavasya/Vishti)');
    }

    // Weekday lord vs purpose: friendly weekday boosts
    const friendlyLords: Record<string, string[]> = {
      Sun: ['Jupiter', 'Moon', 'Mars'], Moon: ['Sun', 'Mercury'], Mars: ['Sun', 'Moon', 'Jupiter'],
      Mercury: ['Sun', 'Venus'], Jupiter: ['Sun', 'Moon', 'Mars'], Venus: ['Mercury', 'Saturn'],
      Saturn: ['Mercury', 'Venus'],
    };
    if (friendlyLords[weekdayLord]?.includes('Jupiter')) {
      score += 1;
      reasons.push(`Weekday lord ${weekdayLord} supports the endeavor`);
    }

    if (bestWindow) {
      score += 2;
      reasons.push(`Best Choghadiya window available: ${bestWindow.start}-${bestWindow.end} (${bestWindow.choghadiya})`);
    } else {
      reasons.push('No clean auspicious window today - consider another date');
    }

    reasons.push(`Rahu Kaal ${this.fmtHour(rahuStartH)}-${this.fmtHour(rahuEndH)} must be avoided`);

    const verdict: AdvancedMuhurtaResult['verdict'] =
      score >= 5 ? 'excellent' : score >= 3 ? 'good' : score >= 2 ? 'neutral' : 'avoid';

    return {
      purpose,
      date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      bestWindow,
      windows: slots,
      rahuKaal: { start: this.fmtHour(rahuStartH), end: this.fmtHour(rahuEndH) },
      tithi: `${panchang.tithi.paksha} ${panchang.tithi.name}`,
      nakshatra: panchang.nakshatra.name,
      weekday: WEEKDAY_NAMES[weekday],
      weekdayLord,
      verdict,
      reasons,
    };
  }

  private getPanchangForMuhurta(year: number, month: number, day: number) {
    const jd = this.ephemeris.toJulianDay(year, month, day, 12);
    const ayanamsa = this.ephemeris.getAyanamsa(jd);
    const sun = this.ephemeris.getPlanetPosition(jd, 0, ayanamsa);
    const moon = this.ephemeris.getPlanetPosition(jd, 1, ayanamsa);
    const diff = (moon.siderealLongitude - sun.siderealLongitude + 360) % 360;
    const tithiNum = Math.floor(diff / 12) + 1;
    const paksha = tithiNum <= 15 ? 'Shukla' : 'Krishna';
    const shuklaNames = ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi',
      'Saptami', 'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi', 'Purnima'];
    const krishnaNames = ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi',
      'Saptami', 'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi', 'Amavasya'];
    const localNum = paksha === 'Shukla' ? tithiNum : tithiNum - 15;
    const tithiName = paksha === 'Shukla' ? shuklaNames[localNum - 1] : krishnaNames[localNum - 1];
    const karanas = ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti',
      'Shakuni', 'Chatushpada', 'Naga', 'Kimstughna'];
    const karanaName = karanas[(Math.floor((diff % 12) / 6)) % 11];
    return {
      tithi: { name: tithiName, number: tithiNum, paksha: paksha as 'Shukla' | 'Krishna' },
      nakshatra: this.ephemeris.getNakshatra(moon.siderealLongitude),
      karana: { name: karanaName },
    };
  }

  private signIndexOf(name: string): number {
    const idx = SIGNS.indexOf(name);
    if (idx === -1) throw new BadRequestException(`Unknown sign: ${name}`);
    return idx;
  }

  private fmtHour(h: number): string {
    const hh = ((h % 24) + 24) % 24;
    const hours = Math.floor(hh);
    const mins = Math.round((hh - hours) * 60);
    return `${String(hours).padStart(2, '0')}:${String(mins === 60 ? 0 : mins).padStart(2, '0')}`;
  }

  private parseHour(hhmm: string): number {
    const [h, m] = hhmm.split(':').map(Number);
    return h + m / 60;
  }
}