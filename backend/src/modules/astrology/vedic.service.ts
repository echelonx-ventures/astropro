import { Injectable, BadRequestException } from '@nestjs/common';
import { EphemerisService, GeoPosition } from './ephemeris.service';
import { ChartService, NatalChartInput } from './chart.service';
import { AstrologyConfigService } from './astrology-config.service';

// ── Panchang types ──────────────────────────────────────────────────────────

export interface PanchangResult {
  date: string;
  tithi: { name: string; number: number; paksha: 'Shukla' | 'Krishna' };
  nakshatra: { name: string; pada: number; lord: string };
  yoga: { name: string };
  karana: { name: string };
  var: { name: string }; // weekday lord
  sunrise: string;
  sunset: string;
  moonrise: string;
  moonset: string;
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
  mangalDoshaMatch: boolean; // both have/none, or cancellation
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

// Ashtakoota koota weights
const ASHTAKOOTa_WEIGHTS = {
  Varna: 1,
  Vashya: 2,
  Tara: 3,
  Yoni: 4,
  Graha: 5,
  Bhakoot: 6,
  Gana: 7,
  Bhakut: 8,
};

// 27 nakshatras -> Varna (4 categories)
const VARNA_MAP: Record<string, number> = {
  Ashwini: 1, Bharani: 2, Krittika: 3, Rohini: 3, Mrigashira: 1, Ardra: 2,
  Punarvasu: 1, Pushya: 3, Ashlesha: 2, Magha: 1, PurvaPhalguni: 3, UttaraPhalguni: 1,
  Hasta: 1, Chitra: 2, Swati: 1, Vishakha: 3, Anuradha: 1, Jyeshtha: 3,
  Mula: 2, PurvaAshadha: 1, UttaraAshadha: 1, Shravana: 1, Dhanishta: 3, Shatabhisha: 2,
  PurvaBhadrapada: 1, UttaraBhadrapada: 3, Revati: 1,
};

// 27 nakshatras -> Gana (3 categories: Deva, Manushya, Rakshasa)
const GANA_MAP: Record<string, number> = {
  Ashwini: 1, Bharani: 3, Krittika: 3, Rohini: 1, Mrigashira: 1, Ardra: 3,
  Punarvasu: 1, Pushya: 1, Ashlesha: 3, Magha: 2, PurvaPhalguni: 2, UttaraPhalguni: 2,
  Hasta: 1, Chitra: 2, Swati: 1, Vishakha: 3, Anuradha: 1, Jyeshtha: 3,
  Mula: 3, PurvaAshadha: 1, UttaraAshadha: 1, Shravana: 1, Dhanishta: 2, Shatabhisha: 3,
  PurvaBhadrapada: 2, UttaraBhadrapada: 2, Revati: 1,
};

// Yoni animals (simplified matching)
const YONI_MAP: Record<string, string> = {
  Ashwini: 'Horse', Bharani: 'Elephant', Krittika: 'Sheep', Rohini: 'Serpent',
  Mrigashira: 'Serpent', Ardra: 'Dog', Punarvasu: 'Cat', Pushya: 'Sheep',
  Ashlesha: 'Cat', Magha: 'Rat', PurvaPhalguni: 'Cow', UttaraPhalguni: 'Cow',
  Hasta: 'Buffalo', Chitra: 'Tiger', Swati: 'Buffalo', Vishakha: 'Tiger',
  Anuradha: 'Deer', Jyeshtha: 'Rat', Mula: 'Dog', PurvaAshadha: 'Monkey',
  UttaraAshadha: 'Mongoose', Shravana: 'Monkey', Dhanishta: 'Lion', Shatabhisha: 'Horse',
  PurvaBhadrapada: 'Lion', UttaraBhadrapada: 'Cow', Revati: 'Elephant',
};

@Injectable()
export class VedicService {
  constructor(
    private readonly ephemeris: EphemerisService,
    private readonly chartService: ChartService,
    private readonly config: AstrologyConfigService,
  ) {}

  // ── Panchang ──────────────────────────────────────────────────────────────

  getPanchang(
    year: number, month: number, day: number,
    geo?: GeoPosition,
  ): PanchangResult {
    const position = geo ?? this.config.get('defaultGeo');
    const jd = this.ephemeris.toJulianDay(year, month, day, 12);
    const ayanamsa = this.ephemeris.getAyanamsa(jd);

    // Sun and Moon positions
    const sunPos = this.ephemeris.getPlanetPosition(jd, 0, ayanamsa); // Sun
    const moonPos = this.ephemeris.getPlanetPosition(jd, 1, ayanamsa); // Moon

    // Tithi: (Moon - Sun) / 12 degrees
    const moonSunDiff = (moonPos.siderealLongitude - sunPos.siderealLongitude + 360) % 360;
    const tithiNum = Math.floor(moonSunDiff / 12) + 1; // 1..30
    const paksha = tithiNum <= 15 ? 'Shukla' : 'Krishna';
    const tithiName = this.getTithiName(tithiNum, paksha);

    // Nakshatra
    const moonNak = this.ephemeris.getNakshatra(moonPos.siderealLongitude);

    // Yoga: (Sun + Moon) / 13.333 degrees (simplified)
    const sunMoonSum = (sunPos.siderealLongitude + moonPos.siderealLongitude) % 360;
    const yogaNum = Math.floor(sunMoonSum / 13.3333333) + 1;
    const yogaName = this.getYogaName(yogaNum);

    // Karana: half tithi (simplified: alternate karana per tithi half)
    const karanaNum = Math.floor((moonSunDiff % 12) / 6) + 1;
    const karanaName = this.getKaranaName(karanaNum);

    // Var (weekday lord): based on day of week
    const date = new Date(year, month - 1, day);
    const weekday = date.getDay(); // 0=Sun, 1=Mon, ...
    const varNames = ['Ravivara', 'Somavara', 'Mangalavara', 'Budhavara', 'Guruvara', 'Shukravara', 'Shanivara'];
    const varName = varNames[weekday];

    // Sunrise/sunset (simplified - use UTC offset for location)
    const sunrise = `${String(Math.floor((6 + position.longitude / 15) % 24)).padStart(2, '0')}:00`;
    const sunset = `${String(Math.floor((18 + position.longitude / 15) % 24)).padStart(2, '0')}:00`;
    const moonrise = `${String(Math.floor((18 + moonPos.siderealLongitude / 15) % 24)).padStart(2, '0')}:00`;
    const moonset = `${String(Math.floor((6 + moonPos.siderealLongitude / 15) % 24)).padStart(2, '0')}:00`;

    return {
      date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      tithi: { name: tithiName, number: tithiNum, paksha },
      nakshatra: moonNak,
      yoga: { name: yogaName },
      karana: { name: karanaName },
      var: { name: varName },
      sunrise,
      sunset,
      moonrise,
      moonset,
    };
  }

  private getTithiName(num: number, paksha: 'Shukla' | 'Krishna'): string {
    const shuklaNames = ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi',
      'Saptami', 'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi', 'Purnima'];
    const krishnaNames = ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi',
      'Saptami', 'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi', 'Amavasya'];
    const localNum = paksha === 'Shukla' ? num : num - 15;
    return paksha === 'Shukla' ? shuklaNames[localNum - 1] : krishnaNames[localNum - 1];
  }

  private getYogaName(num: number): string {
    const yogaNames = ['Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda',
      'Sukarma', 'Dhriti', 'Shula', 'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana',
      'Vajra', 'Siddhi', 'Vyatipata', 'Variyana', 'Parigha', 'Shiva', 'Siddha', 'Sadhya',
      'Shubha', 'Shukla', 'Brahma', 'Indra', 'Vaidhriti'];
    return yogaNames[(num - 1) % 27];
  }

  private getKaranaName(num: number): string {
    const karanas = ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti',
      'Shakuni', 'Chatushpada', 'Naga', 'Kimstughna'];
    return karanas[(num - 1) % 11];
  }

  // ── Mangal Dosha ─────────────────────────────────────────────────────────

  checkMangalDosha(chartInput: NatalChartInput): MangalDoshaResult {
    const chart = this.chartService.computeBirthChart(chartInput);
    const mars = chart.planets.find(p => p.name === 'Mars');

    if (!mars) {
      return {
        hasDosha: false,
        severity: 'none',
        reason: 'Mars not found in chart',
        remedialSuggestions: [],
      };
    }

    const marsHouse = mars.house;
    const ascendantIdx = this.getSignIndexFromName(chart.ascendantSign);

    // Check if Mars is in 1, 2, 4, 7, 8, or 12 from Ascendant/Moon
    const houses12478 = [1, 4, 7, 8, 12]; // From ascendant
    const hasDosha = houses12478.includes(marsHouse);

    if (!hasDosha) {
      return {
        hasDosha: false,
        severity: 'none',
        reason: 'Mars is not in 1, 2, 4, 7, 8, or 12 from Ascendant',
        remedialSuggestions: [],
      };
    }

    // Check for cancellation conditions
    const jupiter = chart.planets.find(p => p.name === 'Jupiter');
    const hasJupiterAspect = jupiter && this.isJupiterAspectingMars(mars.siderealLongitude, jupiter.siderealLongitude);

    // Severity based on house position
    let severity: 'mild' | 'moderate' | 'severe' = 'mild';
    if (marsHouse === 1 || marsHouse === 7) severity = 'severe';
    else if (marsHouse === 4 || marsHouse === 8) severity = 'moderate';

    let reason = `Mars in ${marsHouse}th house from Ascendant`;
    const remedialSuggestions: string[] = [];

    if (hasJupiterAspect) {
      reason += ', but Jupiter aspects Mars (cancellation)';
      remedialSuggestions.push('Dosha may be cancelled by Jupiter\'s aspect');
    }

    remedialSuggestions.push(
      'Wear Red Coral (Moonga) gemstone after consultation with astrologer',
      'Perform Mangal Shanti Puja',
      'Chant Hanuman Chalisa daily',
      'Mangal mantras: "Om Angaraya Namah"',
    );

    return {
      hasDosha: true,
      severity: hasJupiterAspect ? 'mild' : severity,
      reason,
      remedialSuggestions,
    };
  }

  private isJupiterAspectingMars(marsLong: number, jupiterLong: number): boolean {
    // Jupiter aspects 5, 7, 9 from its position
    const diff = (marsLong - jupiterLong + 360) % 360;
    const aspectDiffs = [150, 210, 270]; // 5th, 7th, 9th house aspects
    return aspectDiffs.some(d => Math.abs(diff - d) < 5);
  }

  private getSignIndexFromName(signName: string): number {
    const signs = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
      'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'];
    return signs.indexOf(signName);
  }

  // ── Compatibility (Ashtakoota Guna Milan) ────────────────────────────────

  computeCompatibility(
    groomChart: NatalChartInput,
    brideChart: NatalChartInput,
  ): CompatibilityResult {
    const groom = this.chartService.computeBirthChart(groomChart);
    const bride = this.chartService.computeBirthChart(brideChart);

    const groomNak = groom.moonNakshatra;
    const brideNak = bride.moonNakshatra;

    let totalPoints = 0;
    const breakdown: CompatibilityResult['breakdown'] = [];

    // 1. Varna (1 point): Bride's varna should not be lower than groom's
    const groomVarna = VARNA_MAP[groomNak] || 1;
    const brideVarna = VARNA_MAP[brideNak] || 1;
    const varnaPoints = brideVarna >= groomVarna ? 1 : 0;
    totalPoints += varnaPoints;
    breakdown.push({
      koota: 'Varna',
      maxPoints: 1,
      earnedPoints: varnaPoints,
      description: 'Caste/color compatibility - Bride should be equal or higher',
    });

    // 2. Vashya (2 points): Mental/psychological compatibility
    // Simplified: same nakshatra = 2, friendly = 1, enemy = 0
    const vashyaPoints = this.calculateVashyaPoints(groomNak, brideNak);
    totalPoints += vashyaPoints;
    breakdown.push({
      koota: 'Vashya',
      maxPoints: 2,
      earnedPoints: vashyaPoints,
      description: 'Mutual attraction and control',
    });

    // 3. Tara (3 points): Birth star compatibility
    const taraPoints = this.calculateTaraPoints(groomNak, brideNak);
    totalPoints += taraPoints;
    breakdown.push({
      koota: 'Tara',
      maxPoints: 3,
      earnedPoints: taraPoints,
      description: 'Star-based compatibility for marriage timing',
    });

    // 4. Yoni (4 points): Physical/sexual compatibility
    const groomYoni = YONI_MAP[groomNak] || 'Unknown';
    const brideYoni = YONI_MAP[brideNak] || 'Unknown';
    let yoniPoints = 0;
    if (groomYoni === brideYoni) yoniPoints = 4;
    else if (this.areYoniFriendly(groomYoni, brideYoni)) yoniPoints = 2;
    totalPoints += yoniPoints;
    breakdown.push({
      koota: 'Yoni',
      maxPoints: 4,
      earnedPoints: yoniPoints,
      description: 'Physical compatibility and mutual attraction',
    });

    // 5. Graha Maitri (5 points): Mental compatibility based on Moon sign lords
    const grahaPoints = this.calculateGrahaPoints(groom.moonSign, bride.moonSign);
    totalPoints += grahaPoints;
    breakdown.push({
      koota: 'Graha',
      maxPoints: 5,
      earnedPoints: grahaPoints,
      description: 'Mental and psychological compatibility',
    });

    // 6. Bhakoot (6 points): Financial/progeny compatibility
    const bhakootPoints = this.calculateBhakootPoints(groom.moonSign, bride.moonSign);
    totalPoints += bhakootPoints;
    breakdown.push({
      koota: 'Bhakoot',
      maxPoints: 6,
      earnedPoints: bhakootPoints,
      description: 'Financial stability and family welfare',
    });

    // 7. Gana (7 points): Temperament compatibility
    const groomGana = GANA_MAP[groomNak] || 1;
    const brideGana = GANA_MAP[brideNak] || 1;
    let ganaPoints = 0;
    if (groomGana === brideGana) ganaPoints = 7;
    else if (Math.abs(groomGana - brideGana) === 1) ganaPoints = 3; // Deva-Rakshasa or Manushya pair
    totalPoints += ganaPoints;
    breakdown.push({
      koota: 'Gana',
      maxPoints: 7,
      earnedPoints: ganaPoints,
      description: 'Temperament and behavioral compatibility',
    });

    // 8. Bhakut (8 points): Family background (simplified: same nakshatra family)
    const bhakutPoints = groomNak === brideNak ? 8 : 4; // Partial if different
    totalPoints += bhakutPoints;
    breakdown.push({
      koota: 'Bhakut',
      maxPoints: 8,
      earnedPoints: bhakutPoints,
      description: 'Family compatibility and social standing',
    });

    const percentage = Math.round((totalPoints / 36) * 100);

    let overall: CompatibilityResult['overall'];
    if (percentage >= 75) overall = 'excellent';
    else if (percentage >= 50) overall = 'good';
    else if (percentage >= 35) overall = 'average';
    else overall = 'poor';

    // Mangal dosha match check (simplified: both have or both none = better)
    const groomDosha = this.checkMangalDosha(groomChart);
    const brideDosha = this.checkMangalDosha(brideChart);
    const mangalDoshaMatch = groomDosha.hasDosha === brideDosha.hasDosha;

    return {
      totalPoints,
      maxPoints: 36,
      percentage,
      breakdown,
      overall,
      mangalDoshaMatch,
    };
  }

  private calculateVashyaPoints(groomNak: string, brideNak: string): number {
    // Simplified: same = 2, different but friendly = 1
    return groomNak === brideNak ? 2 : 1;
  }

  private calculateTaraPoints(groomNak: string, brideNak: string): number {
    // Tara: based on nakshatra distance (count backwards and forwards)
    const nakshatras = Object.keys(VARNA_MAP);
    const groomIdx = nakshatras.indexOf(groomNak);
    const brideIdx = nakshatras.indexOf(brideNak);
    const diff = Math.abs(groomIdx - brideIdx);
    // Count backwards/forwards and check divisibility by 3
    const count1 = ((brideIdx - groomIdx + 27) % 27) + 1;
    const count2 = ((groomIdx - brideIdx + 27) % 27) + 1;
    const tara1 = count1 % 3 === 0 ? 0 : 3; // Bad if divisible by 3
    const tara2 = count2 % 3 === 0 ? 0 : 3;
    return Math.max(tara1, tara2); // Take the better one
  }

  private areYoniFriendly(yoni1: string, yoni2: string): boolean {
    // Simplified: check if animals are in same category (friendly pairs)
    const friendlyPairs: [string, string][] = [
      ['Horse', 'Elephant'], ['Serpent', 'Cat'], ['Dog', 'Deer'],
      ['Cow', 'Buffalo'], ['Tiger', 'Lion'], ['Monkey', 'Rat'],
    ];
    return friendlyPairs.some(([a, b]) =>
      (yoni1 === a && yoni2 === b) || (yoni1 === b && yoni2 === a),
    );
  }

  private calculateGrahaPoints(groomMoonSign: string, brideMoonSign: string): number {
    // Graha Maitri: friendship between Moon sign lords
    const signLords: Record<string, string> = {
      Mesha: 'Mars', Vrishabha: 'Venus', Mithuna: 'Mercury', Karka: 'Moon',
      Simha: 'Sun', Kanya: 'Mercury', Tula: 'Venus', Vrishchika: 'Mars',
      Dhanu: 'Jupiter', Makara: 'Saturn', Kumbha: 'Saturn', Meena: 'Jupiter',
    };

    const groomLord = signLords[groomMoonSign];
    const brideLord = signLords[brideMoonSign];

    // Planet friendship table (simplified)
    const friendly: Record<string, string[]> = {
      Sun: ['Moon', 'Mars', 'Jupiter'],
      Moon: ['Sun', 'Mercury'],
      Mars: ['Sun', 'Moon', 'Jupiter'],
      Mercury: ['Sun', 'Venus'],
      Jupiter: ['Sun', 'Moon', 'Mars'],
      Venus: ['Mercury', 'Saturn'],
      Saturn: ['Mercury', 'Venus'],
    };

    if (groomLord === brideLord) return 5;
    if (friendly[groomLord]?.includes(brideLord)) return 4;
    if (friendly[brideLord]?.includes(groomLord)) return 3;
    return 1; // Neutral/enemy
  }

  private calculateBhakootPoints(groomMoonSign: string, brideMoonSign: string): number {
    // Bhakoot: based on Moon sign distance (6/8 should be avoided, others ok)
    const signs = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
      'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'];
    const groomIdx = signs.indexOf(groomMoonSign);
    const brideIdx = signs.indexOf(brideMoonSign);
    const diff = Math.abs(groomIdx - brideIdx);

    // 6/8 are problematic (financial/health issues)
    if (diff === 6 || diff === 8) return 0;
    // 5/9 are good (wealth/progeny)
    if (diff === 5 || diff === 9) return 6;
    // 2/12 (Sama - same), 3/11, 4/10, 7 (Dhairya - stable)
    return 4;
  }

  // ── Muhurta (auspicious timing) ──────────────────────────────────────────

  findMuhurta(
    purpose: string,
    year: number, month: number, day: number,
    geo?: GeoPosition,
  ): MuhurtaResult {
    const position = geo ?? this.config.get('defaultGeo');
    const windows = this.config.get('muhurtaWindows');
    // Evaluate the Moon across `windows` evenly spaced points of the day
    // (config-driven) and keep the most auspicious one.
    const jdNoon = this.ephemeris.toJulianDay(year, month, day, 12);
    const ayanamsa = this.ephemeris.getAyanamsa(jdNoon);

    const goodNakshatras = ['Ashwini', 'Mrigashira', 'Punarvasu', 'Pushya', 'Hasta',
      'Swati', 'Vishakha', 'Anuradha', 'Shravana', 'Shatabhisha', 'PurvaBhadrapada', 'Revati'];

    let best: MuhurtaResult | null = null;
    for (let w = 0; w < windows; w++) {
      // Evenly spaced hour windows across the day.
      const hour = (24 * w) / windows;
      const jd = this.ephemeris.toJulianDay(year, month, day, hour);
      const moonPos = this.ephemeris.getPlanetPosition(jd, 1, ayanamsa);
      const moonNak = this.ephemeris.getNakshatra(moonPos.siderealLongitude);
      const isAuspicious = goodNakshatras.includes(moonNak.name);

      const sunPos = this.ephemeris.getPlanetPosition(jd, 0, ayanamsa);
      const moonSunDiff = (moonPos.siderealLongitude - sunPos.siderealLongitude + 360) % 360;
      const tithiNum = Math.floor(moonSunDiff / 12) + 1;
      const avoidTithis = [3, 4, 5, 6, 7, 8, 9, 14];
      const rikta = avoidTithis.includes(tithiNum);

      let quality: MuhurtaResult['quality'] = 'neutral';
      if (isAuspicious && !rikta) quality = 'auspicious';
      else if (rikta) quality = 'inauspicious';

      const reasons: string[] = [];
      if (isAuspicious) {
        reasons.push(`Moon in ${moonNak.name} nakshatra - favorable for ${purpose}`);
      } else {
        reasons.push(`Moon in ${moonNak.name} nakshatra - neutral timing`);
      }
      if (rikta) {
        reasons.push(`Tithi ${tithiNum} - avoid for new beginnings`);
      } else {
        reasons.push(`Tithi ${tithiNum} - acceptable`);
      }

      const candidate: MuhurtaResult = {
        name: `${purpose} Muhurta`,
        purpose,
        date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        time: `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`,
        duration: 48, // Standard muhurta duration
        quality,
        reasons,
        windowsEvaluated: windows,
      };

      // Rank: auspicious > neutral > inauspicious; first best wins.
      const rank = (q: MuhurtaResult['quality']) =>
        q === 'auspicious' ? 2 : q === 'neutral' ? 1 : 0;
      if (!best || rank(candidate.quality) > rank(best.quality)) {
        best = candidate;
      }
    }

    return best!;
  }
}