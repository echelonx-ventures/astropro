import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { EphemerisService, PlanetPosition, GeoPosition } from './ephemeris.service';

// ── Types ────────────────────────────────────────────────────────────────────

export interface NatalChartInput {
  year: number;
  month: number; // 1..12
  day: number;   // 1..31
  hour: number;  // 0..23
  minute?: number; // 0..59
  geo: GeoPosition;
  houseSystem?: 'P' | 'K' | 'W'; // Placidus (default), Koch, Whole
}

export interface ChartPlanet {
  name: string;
  indianName: string;
  siderealLongitude: number;
  sign: string;
  house: number; // 1..12 (based on sidereal ascendant)
  retrograde: boolean;
  isExalted: boolean;
  isDebilitated: boolean;
  nakshatra: string;
  pada: number;
}

export interface DivisionalChart {
  chartType: 'D1' | 'D9' | 'D10' | 'D16' | 'D24' | 'D60';
  /** 12 houses -> planet names that fall in each */
  houses: Record<number, string[]>;
  planets: { name: string; house: number }[];
}

export interface VimshottariDasha {
  periods: {
    mahadasha: string;
    antardasha: string;
    startDate: Date;
    endDate: Date;
  }[];
  currentMahadasha: string;
  currentAntardasha: string;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
}

export interface BirthChartResult {
  input: NatalChartInput;
  ayanamsa: number;
  julianDay: number;
  ascendantSign: string;
  sunSign: string;
  moonSign: string;
  moonNakshatra: string;
  moonNakshatraLord: string;
  moonPada: number;
  planets: ChartPlanet[];
  divisionalCharts: DivisionalChart[];
  vimshottariDasha: VimshottariDasha;
}

// Vedic exaltation/debilitation degrees (sidereal)
const EXALTATION_DEGS: Record<string, number> = {
  Sun: 10, Moon: 33, Mars: 28, Mercury: 15,
  Jupiter: 5, Venus: 27, Saturn: 20,
};
const DEBILITATION_DEGS: Record<string, number> = {
  Sun: 200, Moon: 215, Mars: 208, Mercury: 345,
  Jupiter: 185, Venus: 107, Saturn: 30,
};

// Vimshottari dasha periods (years)
const VIMSHOTTARI_YEARS: Record<string, number> = {
  Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7,
  Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17,
};

// Vimshottari order starting from Ashwini (Ketu)
const DASHA_ORDER = [
  'Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury',
];

// Divisional chart divisors: chart type -> divisor for house calculation
const DIVISIONAL_DIVISORS: Record<string, number> = {
  D9: 9, D10: 10, D16: 16, D24: 24, D60: 60,
};

// Special case: D10 (Dashamsa) uses specific rules for each planet
const D10_EXCEPTIONS: Record<string, { start: number; skip: number }> = {
  // Sun: from 5th house, skip 6; Moon: from 5th, skip 8; etc.
  // Simplified: use standard dasamsa rules per planet sign
};

@Injectable()
export class ChartService {
  private readonly logger = new Logger(ChartService.name);

  constructor(private readonly ephemeris: EphemerisService) {}

  private validateInput(input: NatalChartInput): void {
    if (input.year < 1900 || input.year > 2100) {
      throw new BadRequestException('Year must be between 1900 and 2100');
    }
    if (input.month < 1 || input.month > 12) {
      throw new BadRequestException('Month must be 1-12');
    }
    if (input.day < 1 || input.day > 31) {
      throw new BadRequestException('Day must be 1-31');
    }
    if (input.hour < 0 || input.hour > 23) {
      throw new BadRequestException('Hour must be 0-23');
    }
    if (input.geo.latitude < -90 || input.geo.latitude > 90) {
      throw new BadRequestException('Latitude must be -90 to 90');
    }
    if (input.geo.longitude < -180 || input.geo.longitude > 180) {
      throw new BadRequestException('Longitude must be -180 to 180');
    }
  }

  private getHouseFromSidereal(planetSiderealLong: number, ascendantSiderealLong: number): number {
    // House = (planet - ascendant) / 30, 1-indexed
    const diff = (planetSiderealLong - ascendantSiderealLong + 360) % 360;
    return Math.floor(diff / 30) + 1;
  }

  private checkExaltationDebilitation(name: string, siderealLong: number): {
    isExalted: boolean;
    isDebilitated: boolean;
  } {
    const exaltDeg = EXALTATION_DEGS[name];
    const debilDeg = DEBILITATION_DEGS[name];
    if (exaltDeg !== undefined) {
      const signIdx = Math.floor(siderealLong / 30);
      const degInSign = siderealLong % 30;
      const exaltSignIdx = Math.floor(exaltDeg / 30);
      const exaltDegInSign = exaltDeg % 30;
      if (signIdx === exaltSignIdx && Math.abs(degInSign - exaltDegInSign) < 5) {
        return { isExalted: true, isDebilitated: false };
      }
    }
    if (debilDeg !== undefined) {
      const signIdx = Math.floor(siderealLong / 30);
      const degInSign = siderealLong % 30;
      const debilSignIdx = Math.floor(debilDeg / 30);
      const debilDegInSign = debilDeg % 30;
      if (signIdx === debilSignIdx && Math.abs(degInSign - debilDegInSign) < 5) {
        return { isExalted: false, isDebilitated: true };
      }
    }
    return { isExalted: false, isDebilitated: false };
  }

  private buildChartPlanets(planets: PlanetPosition[], ascendantSiderealLong: number): ChartPlanet[] {
    return planets
      .filter(p => p.name !== 'Rahu' && p.name !== 'Ketu') // Exclude nodes from main chart planets
      .map(p => {
        const nakInfo = this.ephemeris.getNakshatra(p.siderealLongitude);
        const { isExalted, isDebilitated } = this.checkExaltationDebilitation(p.name, p.siderealLongitude);
        return {
          name: p.name,
          indianName: p.indianName,
          siderealLongitude: p.siderealLongitude,
          sign: this.ephemeris.getSignName(p.siderealLongitude, true),
          house: this.getHouseFromSidereal(p.siderealLongitude, ascendantSiderealLong),
          retrograde: p.speed < 0,
          isExalted,
          isDebilitated,
          nakshatra: nakInfo.name,
          pada: nakInfo.pada,
        };
      });
  }

  private buildDivisionalChart(
    chartPlanets: ChartPlanet[],
    ascendantSiderealLong: number,
    type: 'D9' | 'D10' | 'D16' | 'D24' | 'D60',
  ): DivisionalChart {
    const divisor = DIVISIONAL_DIVISORS[type];
    const houses: Record<number, string[]> = {};
    for (let i = 1; i <= 12; i++) houses[i] = [];

    const planets = chartPlanets.map(p => {
      let newHouse: number;

      if (type === 'D9') {
        // Navamsa: standard formula
        const degInSign = p.siderealLongitude % 30;
        const signIdx = Math.floor(p.siderealLongitude / 30);
        const navamsaIdx = Math.floor(degInSign / 3.3333333);
        // Cardinal signs start from Aries, Fixed from Capricorn, Mutable from Gemini
        const signType = signIdx % 3; // 0=cardinal, 1=fixed, 2=mutable
        const startSign = signType === 0 ? 0 : signType === 1 ? 9 : 4;
        const newSignIdx = (startSign + navamsaIdx) % 12;
        newHouse = this.getHouseFromSidereal(newSignIdx * 30, ascendantSiderealLong);
      } else if (type === 'D10') {
        // Dashamsa (simplified): use house division based on sign type
        const degInSign = p.siderealLongitude % 30;
        const signIdx = Math.floor(p.siderealLongitude / 30);
        const dasamsaIdx = Math.floor(degInSign / 3);
        // Odd signs: 10th->1st, Even signs: 1st->10th etc.
        const isOddSign = signIdx % 2 === 0;
        newHouse = isOddSign
          ? ((p.house + dasamsaIdx - 1) % 12) + 1
          : ((p.house + dasamsaIdx + 5) % 12) + 1;
      } else {
        // Generic formula for D16, D24, D60
        const degInSign = p.siderealLongitude % 30;
        const partSize = 30 / divisor;
        const partIdx = Math.floor(degInSign / partSize);
        const newSignIdx = (Math.floor(p.siderealLongitude / 30) + partIdx) % 12;
        newHouse = this.getHouseFromSidereal(newSignIdx * 30, ascendantSiderealLong);
      }

      houses[newHouse].push(p.name);
      return { name: p.name, house: newHouse };
    });

    return { chartType: type, houses, planets };
  }

  private computeVimshottariDasha(
    moonSiderealLong: number,
    birthDate: Date,
  ): VimshottariDasha {
    // Determine starting dasha lord from Moon's nakshatra
    const nakInfo = this.ephemeris.getNakshatra(moonSiderealLong);
    const startLord = nakInfo.lord;
    const startIdx = DASHA_ORDER.indexOf(startLord);
    if (startIdx === -1) {
      throw new BadRequestException('Invalid nakshatra lord for dasha calculation');
    }

    // Degree within the nakshatra
    const nakStartDeg = (startIdx * 13.3333333);
    const degInNak = moonSiderealLong - nakStartDeg;
    const nakLength = 13.3333333;
    const fractionElapsed = degInNak / nakLength;

    // Remaining dasha for first lord
    const firstLordYears = VIMSHOTTARI_YEARS[startLord];
    const remainingYears = firstLordYears * (1 - fractionElapsed);

    const periods: VimshottariDasha['periods'] = [];
    let currentDate = new Date(birthDate);
    currentDate.setFullYear(currentDate.getFullYear()); // Ensure integer year
    const startDate = new Date(birthDate);
    startDate.setDate(startDate.getDate() + Math.round(remainingYears * 365.25));

    // Add first (partial) mahadasha
    periods.push({
      mahadasha: startLord,
      antardasha: startLord, // Simplified: show mahadasha lord
      startDate: birthDate,
      endDate: startDate,
    });

    // Build subsequent mahadashas
    let prevEnd = startDate;
    for (let i = 1; i < DASHA_ORDER.length; i++) {
      const lord = DASHA_ORDER[(startIdx + i) % DASHA_ORDER.length];
      const years = VIMSHOTTARI_YEARS[lord];
      const nextDate = new Date(prevEnd);
      nextDate.setDate(nextDate.getDate() + Math.round(years * 365.25));

      periods.push({
        mahadasha: lord,
        antardasha: lord, // Simplified
        startDate: prevEnd,
        endDate: nextDate,
      });
      prevEnd = nextDate;
    }

    // Find current period (based on now)
    const now = new Date();
    const currentPeriod = periods.find(
      p => now >= p.startDate && now < p.endDate,
    );

    if (!currentPeriod) {
      // Past all periods (extend beyond lifetime - use first cycle repeat)
      const firstPeriod = periods[0];
      const cycleLength = periods[periods.length - 1].endDate.getTime() - periods[0].startDate.getTime();
      const offset = now.getTime() - periods[0].startDate.getTime();
      const repeatIdx = Math.floor(offset / cycleLength);
      const repeatStart = new Date(periods[0].startDate.getTime() + repeatIdx * cycleLength);
      const repeatPeriods = periods.map(p => ({
        mahadasha: p.mahadasha,
        antardasha: p.antardasha,
        startDate: new Date(p.startDate.getTime() + repeatIdx * cycleLength),
        endDate: new Date(p.endDate.getTime() + repeatIdx * cycleLength),
      }));
      const current = repeatPeriods.find(p => now >= p.startDate && now < p.endDate);
      return {
        periods: repeatPeriods,
        currentMahadasha: current?.mahadasha ?? 'Unknown',
        currentAntardasha: current?.antardasha ?? 'Unknown',
        currentPeriodStart: current?.startDate ?? now,
        currentPeriodEnd: current?.endDate ?? now,
      };
    }

    return {
      periods,
      currentMahadasha: currentPeriod.mahadasha,
      currentAntardasha: currentPeriod.antardasha,
      currentPeriodStart: currentPeriod.startDate,
      currentPeriodEnd: currentPeriod.endDate,
    };
  }

  computeBirthChart(input: NatalChartInput): BirthChartResult {
    this.validateInput(input);

    const eph = this.ephemeris.computeFullEphemeris(
      input.year,
      input.month,
      input.day,
      input.hour,
      input.minute ?? 0,
      input.geo,
    );

    const ascendantSiderealLong = eph.ascendant.siderealAscendant;
    const chartPlanets = this.buildChartPlanets(eph.planets, ascendantSiderealLong);

    // Moon data for dasha
    const moonPlanet = chartPlanets.find(p => p.name === 'Moon');
    if (!moonPlanet) throw new BadRequestException('Moon not found in chart');
    const moonSiderealLong = moonPlanet.siderealLongitude;
    const birthDate = new Date(input.year, input.month - 1, input.day, input.hour, input.minute ?? 0);

    // Vimshottari dasha
    const vimshottari = this.computeVimshottariDasha(moonSiderealLong, birthDate);

    // Divisional charts
    const divisionalTypes: Array<'D9' | 'D10' | 'D16' | 'D24' | 'D60'> = ['D9', 'D10', 'D16', 'D24', 'D60'];
    const divisionalCharts = divisionalTypes.map(type =>
      this.buildDivisionalChart(chartPlanets, ascendantSiderealLong, type),
    );

    // Moon nakshatra info
    const moonNakInfo = this.ephemeris.getNakshatra(moonSiderealLong);

    return {
      input,
      ayanamsa: eph.ayanamsa,
      julianDay: eph.julianDay,
      ascendantSign: eph.ascendantSign,
      sunSign: eph.sunSign,
      moonSign: eph.moonSign,
      moonNakshatra: moonNakInfo.name,
      moonNakshatraLord: moonNakInfo.lord,
      moonPada: moonNakInfo.pada,
      planets: chartPlanets,
      divisionalCharts,
      vimshottariDasha: vimshottari,
    };
  }
}