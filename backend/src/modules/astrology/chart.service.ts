import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { EphemerisService, PlanetPosition, GeoPosition } from './ephemeris.service';

// ── Types ────────────────────────────────────────────────────────────────────

export interface NatalChartInput {
  year: number;
  month: number; // 1..12
  day: number;   // 1..31
  hour?: number; // 0..23 (default: 12)
  minute?: number; // 0..59
  geo?: GeoPosition; // default: New Delhi
  houseSystem?: 'P' | 'K' | 'W'; // Placidus (default), Koch, Whole
}

export interface ChartPlanet {
  name: string;
  indianName: string;
  siderealLongitude: number;
  sign: string;
  house: number; // 1..12 (based on sidereal ascendant)
  retrograde: boolean;
  isCombust: boolean; // within orb of Sun
  isExalted: boolean;
  isDebilitated: boolean;
  nakshatra: string;
  pada: number;
}

export interface PlanetAspect {
  from: string; // planet name
  to: string;   // planet name
  type: 'full' | 'partial' | 'special';
  orb: number; // exact degrees
}

export interface PlanetStrength {
  name: string;
  dignity: 'exalted' | 'own' | 'friend' | 'neutral' | 'enemy' | 'debilitated';
  directionalStrength: number; // 0-100
  retrogradePenalty: number; // -20 if retrograde
  combustionPenalty: number; // -30 if combust
  totalScore: number; // 0-100
}

export interface DivisionalChart {
  chartType: string; // D1, D2, D3... D60 (Shodashvarga)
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

export interface Yoga {
  name: string;
  type: 'Raja' | 'Dhana' | 'Vedha' | 'NeechaBhanga' | 'Others';
  description: string;
  strength: number; // 0-100
  planets: string[]; // planets involved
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
  aspects: PlanetAspect[];
  strengths: PlanetStrength[];
  divisionalCharts: DivisionalChart[];
  vimshottariDasha: VimshottariDasha;
  yogas: Yoga[];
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

// Vedic aspects (Parashara system)
const VEDIC_ASPECTS: Record<string, number[]> = {
  Saturn: [4, 7, 10], // aspects 4th, 7th, 10th from own position
  Jupiter: [5, 7, 9], // aspects 5th, 7th, 9th
  Mars: [4, 7, 8],    // aspects 4th, 7th, 8th
  // All others aspect 7th only
};

// Sign lords (ruler)
const SIGN_LORDS: Record<string, string> = {
  Mesha: 'Mars', Vrishabha: 'Venus', Mithuna: 'Mercury', Karka: 'Moon',
  Simha: 'Sun', Kanya: 'Mercury', Tula: 'Venus', Vrishchika: 'Mars',
  Dhanu: 'Jupiter', Makara: 'Saturn', Kumbha: 'Saturn', Meena: 'Jupiter',
};

// Planet friendship (neutral = not enemy/friend)
const PLANET_FRIENDS: Record<string, { friends: string[]; enemies: string[] }> = {
  Sun: { friends: ['Moon', 'Mars', 'Jupiter'], enemies: ['Venus', 'Saturn'] },
  Moon: { friends: ['Sun', 'Mercury'], enemies: [] },
  Mars: { friends: ['Sun', 'Moon', 'Jupiter'], enemies: ['Mercury'] },
  Mercury: { friends: ['Sun', 'Venus'], enemies: ['Moon'] },
  Jupiter: { friends: ['Sun', 'Moon', 'Mars'], enemies: ['Mercury', 'Venus'] },
  Venus: { friends: ['Mercury', 'Saturn'], enemies: ['Sun', 'Moon'] },
  Saturn: { friends: ['Mercury', 'Venus'], enemies: ['Sun', 'Moon', 'Mars'] },
};

// Divisional chart divisors: chart type -> divisor for house calculation
const DIVISIONAL_DIVISORS: Record<string, number> = {
  D2: 2, D3: 3, D4: 4, D5: 5, D7: 7, D8: 8, D9: 9, D10: 10,
  D12: 12, D16: 16, D20: 20, D24: 24, D27: 27, D30: 30, D40: 40, D45: 45, D60: 60,
};

// Shodashvarga (16 divisional charts) per Parashara
const SHODASHVARGA = ['D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8',
                      'D9', 'D10', 'D12', 'D16', 'D20', 'D24', 'D27', 'D30', 'D40', 'D45', 'D60'];

@Injectable()
export class ChartService {
  private readonly logger = new Logger(ChartService.name);

  constructor(private readonly ephemeris: EphemerisService) {}

  private validateInput(input: NatalChartInput): void {
    if (typeof input.year !== 'number' || input.year < 1900 || input.year > 2100) {
      throw new BadRequestException('Year is required and must be between 1900 and 2100');
    }
    if (typeof input.month !== 'number' || input.month < 1 || input.month > 12) {
      throw new BadRequestException('Month is required and must be 1-12');
    }
    if (typeof input.day !== 'number' || input.day < 1 || input.day > 31) {
      throw new BadRequestException('Day is required and must be 1-31');
    }
    const daysInMonth = new Date(input.year, input.month, 0).getDate();
    if (input.day > daysInMonth) {
      throw new BadRequestException(
        `Day is invalid for ${input.year}-${input.month}: that month has ${daysInMonth} days`,
      );
    }
    if (Number.isNaN(input.hour) || (input.hour !== undefined && (input.hour < 0 || input.hour > 23))) {
      throw new BadRequestException('Hour must be 0-23');
    }
    if (input.geo) {
      if (input.geo.latitude < -90 || input.geo.latitude > 90) {
        throw new BadRequestException('Latitude must be -90 to 90');
      }
      if (input.geo.longitude < -180 || input.geo.longitude > 180) {
        throw new BadRequestException('Longitude must be -180 to 180');
      }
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
    const sunPlanet = planets.find(p => p.name === 'Sun');
    
    return planets
      .filter(p => p.name !== 'Rahu' && p.name !== 'Ketu')
      .map(p => {
        const nakInfo = this.ephemeris.getNakshatra(p.siderealLongitude);
        const { isExalted, isDebilitated } = this.checkExaltationDebilitation(p.name, p.siderealLongitude);
        
        // Combustion: within 10-17 degrees of Sun (varies by planet)
        let isCombust = false;
        if (sunPlanet && p.name !== 'Sun') {
          const diff = Math.abs(p.siderealLongitude - sunPlanet.siderealLongitude);
          const combustionOrb = p.name === 'Mercury' ? 14 : p.name === 'Venus' ? 10 : 17;
          isCombust = diff < combustionOrb || diff > (360 - combustionOrb);
        }
        
        return {
          name: p.name,
          indianName: p.indianName,
          siderealLongitude: p.siderealLongitude,
          sign: this.ephemeris.getSignName(p.siderealLongitude, true),
          house: this.getHouseFromSidereal(p.siderealLongitude, ascendantSiderealLong),
          retrograde: p.speed < 0,
          isCombust,
          isExalted,
          isDebilitated,
          nakshatra: nakInfo.name,
          pada: nakInfo.pada,
        };
      });
  }

  buildDivisionalChart(
    chartPlanets: ChartPlanet[],
    ascendantSiderealLong: number,
    type: string,
  ): DivisionalChart {
    const divisor = DIVISIONAL_DIVISORS[type] || 1;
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
      } else if (type === 'D2') {
        // Hora: Sun rules odd houses, Moon rules even
        const horaPartIdx = Math.floor(p.siderealLongitude % 30 / 15);
        newHouse = ((p.house - 1) + horaPartIdx * 12) % 12 + 1;
      } else if (type === 'D3') {
        // Drekkana: 3 parts of 10 degrees each
        const drekkanaPartIdx = Math.floor(p.siderealLongitude % 30 / 10);
        const newSignIdx = (Math.floor(p.siderealLongitude / 30) + drekkanaPartIdx * 4) % 12;
        newHouse = this.getHouseFromSidereal(newSignIdx * 30, ascendantSiderealLong);
      } else {
        // Generic formula for all other divisions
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
    const nakInfo = this.ephemeris.getNakshatra(moonSiderealLong);
    const startLord = nakInfo.lord;
    const startIdx = DASHA_ORDER.indexOf(startLord);
    if (startIdx === -1) {
      throw new BadRequestException('Invalid nakshatra lord for dasha calculation');
    }

    const nakStartDeg = (startIdx * 13.3333333);
    const degInNak = moonSiderealLong - nakStartDeg;
    const nakLength = 13.3333333;
    const fractionElapsed = degInNak / nakLength;

    const firstLordYears = VIMSHOTTARI_YEARS[startLord];
    const remainingYears = firstLordYears * (1 - fractionElapsed);

    const periods: VimshottariDasha['periods'] = [];
    let currentDate = new Date(birthDate);
    const startDate = new Date(birthDate);
    startDate.setDate(startDate.getDate() + Math.round(remainingYears * 365.25));

    // Build mahadashas with FULL antardashas
    let prevEnd = startDate;
    for (let i = 1; i <= DASHA_ORDER.length; i++) {
      const mdLord = DASHA_ORDER[(startIdx + i - 1) % DASHA_ORDER.length];
      
      // First (partial) mahadasha
      if (i === 1) {
        // Add all antardashas for first mahadasha
        this.addAntardashas(periods, mdLord, birthDate, startDate, fractionElapsed);
      } else {
        const mdEnd = new Date(prevEnd);
        const mdYears = VIMSHOTTARI_YEARS[mdLord];
        mdEnd.setDate(mdEnd.getDate() + Math.round(mdYears * 365.25));
        
        // Add all antardashas for this mahadasha
        this.addAntardashas(periods, mdLord, prevEnd, mdEnd, 0);
        prevEnd = mdEnd;
      }
    }

    const now = new Date();
    const currentPeriod = periods.find(p => now >= p.startDate && now < p.endDate);

    if (!currentPeriod) {
      // Beyond lifetime - repeat cycle
      const cycleLength = periods[periods.length - 1].endDate.getTime() - periods[0].startDate.getTime();
      const offset = now.getTime() - periods[0].startDate.getTime();
      const repeatIdx = Math.floor(offset / cycleLength);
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

  private addAntardashas(
    periods: VimshottariDasha['periods'],
    mdLord: string,
    mdStart: Date,
    mdEnd: Date,
    fractionElapsed: number,
  ): void {
    const mdYears = VIMSHOTTARI_YEARS[mdLord];
    const mdIdx = DASHA_ORDER.indexOf(mdLord);
    
    // Add antardasha for each planet in order
    let currentElapsedDays = 0;
    for (let i = 0; i < DASHA_ORDER.length; i++) {
      const adLord = DASHA_ORDER[(mdIdx + i) % DASHA_ORDER.length];
      const adYears = (mdYears * VIMSHOTTARI_YEARS[adLord]) / 120;
      
      const adStart = new Date(mdStart);
      const totalDays = Math.round(mdYears * 365.25);
      const initialElapsed = fractionElapsed > 0 ? Math.round(totalDays * fractionElapsed) : 0;
      const adDays = Math.round(adYears * 365.25);
      
      adStart.setDate(adStart.getDate() + initialElapsed + currentElapsedDays);
      const adEnd = new Date(adStart);
      adEnd.setDate(adEnd.getDate() + adDays);
      
      // Skip if beyond mahadasha end (first partial only)
      if (fractionElapsed > 0 && adEnd > mdEnd) break;
      
      periods.push({
        mahadasha: mdLord,
        antardasha: adLord,
        startDate: adStart,
        endDate: adEnd,
      });
      
      currentElapsedDays += adDays;
    }
  }

  private computeAspects(planets: ChartPlanet[]): PlanetAspect[] {
    const aspects: PlanetAspect[] = [];
    
    for (const fromPlanet of planets) {
      const aspectHouses = VEDIC_ASPECTS[fromPlanet.name] || [7]; // Default: 7th only
      
      for (const aspectHouse of aspectHouses) {
        const targetHouse = ((fromPlanet.house + aspectHouse - 1) % 12) + 1;
        
        for (const toPlanet of planets) {
          if (toPlanet.house === targetHouse && toPlanet.name !== fromPlanet.name) {
            aspects.push({
              from: fromPlanet.name,
              to: toPlanet.name,
              type: aspectHouse === 7 ? 'full' : aspectHouse === 5 || aspectHouse === 9 ? 'special' : 'partial',
              orb: Math.abs(toPlanet.siderealLongitude - fromPlanet.siderealLongitude),
            });
          }
        }
      }
    }
    
    return aspects;
  }

  private computeStrengths(planets: ChartPlanet[]): PlanetStrength[] {
    return planets.map(p => {
      let dignity: PlanetStrength['dignity'] = 'neutral';
      let directionalStrength = 50; // Base
      let retrogradePenalty = 0;
      let combustionPenalty = 0;
      
      if (p.isExalted) {
        dignity = 'exalted';
        directionalStrength = 90;
      } else if (p.isDebilitated) {
        dignity = 'debilitated';
        directionalStrength = 20;
      } else {
        // Check own sign
        const lord = SIGN_LORDS[p.sign];
        if (lord === p.name) {
          dignity = 'own';
          directionalStrength = 80;
        } else {
          // Check friendship
          const friendship = PLANET_FRIENDS[lord];
          if (friendship?.friends.includes(p.name)) {
            dignity = 'friend';
            directionalStrength = 70;
          } else if (friendship?.enemies.includes(p.name)) {
            dignity = 'enemy';
            directionalStrength = 30;
          }
        }
      }
      
      if (p.retrograde) retrogradePenalty = -20;
      if (p.isCombust) combustionPenalty = -30;
      
      const totalScore = Math.max(0, Math.min(100, directionalStrength + retrogradePenalty + combustionPenalty));
      
      return {
        name: p.name,
        dignity,
        directionalStrength,
        retrogradePenalty,
        combustionPenalty,
        totalScore,
      };
    });
  }

  computeBirthChart(input: NatalChartInput): BirthChartResult {
    this.validateInput(input);

    const hour = input.hour ?? 12;
    const geo = input.geo ?? { latitude: 28.6139, longitude: 77.209 }; // New Delhi default

    const eph = this.ephemeris.computeFullEphemeris(
      input.year,
      input.month,
      input.day,
      hour,
      input.minute ?? 0,
      geo,
    );

    const ascendantSiderealLong = eph.ascendant.siderealAscendant;
    const chartPlanets = this.buildChartPlanets(eph.planets, ascendantSiderealLong);

    // Moon data for dasha
    const moonPlanet = chartPlanets.find(p => p.name === 'Moon');
    if (!moonPlanet) throw new BadRequestException('Moon not found in chart');
    const moonSiderealLong = moonPlanet.siderealLongitude;
    const birthDate = new Date(input.year, input.month - 1, input.day, hour, input.minute ?? 0);

    // Vimshottari dasha with full antardashas
    const vimshottari = this.computeVimshottariDasha(moonSiderealLong, birthDate);

    // Shodashvarga: 16 divisional charts (D1-D60 per Parashara)
    const divisionalTypes = SHODASHVARGA.filter(d => d !== 'D1'); // Exclude D1 (main chart)
    const divisionalCharts = divisionalTypes.map(type =>
      this.buildDivisionalChart(chartPlanets, ascendantSiderealLong, type),
    );

    // Moon nakshatra info
    const moonNakInfo = this.ephemeris.getNakshatra(moonSiderealLong);

    // Detect yogas
    const yogas = this.detectYogas(chartPlanets, ascendantSiderealLong);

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
      aspects: this.computeAspects(chartPlanets),
      strengths: this.computeStrengths(chartPlanets),
      divisionalCharts,
      vimshottariDasha: vimshottari,
      yogas,
    };
  }

  private detectYogas(planets: ChartPlanet[], ascendantSiderealLong: number): Yoga[] {
    const yogas: Yoga[] = [];
    const ascendantSignIdx = Math.floor(ascendantSiderealLong / 30);
    const signNames = ['Mesha','Vrishabha','Mithuna','Karka','Simha','Kanya',
                       'Tula','Vrishchika','Dhanu','Makara','Kumbha','Meena'];
    
    // ── Raja Yogas (power/authority) ────────────────────────────────────────
    // 1. Kendra-Trikona combination (most classical Raja Yoga)
    const kendra = [1, 4, 7, 10];
    const trikona = [1, 5, 9];
    const kendraPlanets = planets.filter(p => kendra.includes(p.house));
    const trikonaPlanets = planets.filter(p => trikona.includes(p.house));
    
    // Raja Yoga: Lords of kendra & trikona connected (simplified: benefics there)
    const benefics = ['Jupiter', 'Venus', 'Mercury'];
    if (kendraPlanets.some(p => benefics.includes(p.name)) &&
        trikonaPlanets.some(p => benefics.includes(p.name))) {
      yogas.push({
        name: 'Raja Yoga',
        type: 'Raja',
        description: 'Benefics in kendra and trikona houses confer authority',
        strength: 85,
        planets: [...new Set([...kendraPlanets.map(p => p.name), ...trikonaPlanets.map(p => p.name)])],
      });
    }
    
    // 2. Gaja Kesari Yoga: Jupiter in kendra from Moon
    const moonPlanet = planets.find(p => p.name === 'Moon');
    if (moonPlanet) {
      const jupiterInKendra = planets.some(p => p.name === 'Jupiter' && 
        kendra.includes(Math.abs(p.house - moonPlanet.house) % 12 + 1));
      if (jupiterInKendra) {
        yogas.push({
          name: 'Gaja Kesari Yoga',
          type: 'Raja',
          description: 'Jupiter in kendra from Moon - wisdom, fame, authority',
          strength: 80,
          planets: ['Jupiter', 'Moon'],
        });
      }
    }
    
    // 3. Neecha Bhanga Raja Yoga: Debilitated planet with its lord in kendra
    const debilPlanets = planets.filter(p => p.isDebilitated);
    for (const dp of debilPlanets) {
      const lordName = SIGN_LORDS[dp.sign];
      const lordPlanet = planets.find(p => p.name === lordName);
      if (lordPlanet && kendra.includes(lordPlanet.house)) {
        yogas.push({
          name: 'Neecha Bhanga Raja Yoga',
          type: 'Raja',
          description: `${dp.name} debilitation cancelled by ${lordName} in kendra`,
          strength: 90,
          planets: [dp.name, lordName],
        });
      }
    }
    
    // 4. Vipreet Raja Yoga: Malefics in 6/8/12 houses (reverses to give power)
    const dusthana = [6, 8, 12];
    const maleficsInDusthana = planets.filter(p => 
      ['Sun', 'Mars', 'Saturn'].includes(p.name) && dusthana.includes(p.house));
    if (maleficsInDusthana.length >= 2) {
      yogas.push({
        name: 'Vipreet Raja Yoga',
        type: 'Raja',
        description: `Malefics in dusthana houses (${maleficsInDusthana.map(p => `${p.name}:H${p.house}`).join(', ')})`,
        strength: Math.min(100, maleficsInDusthana.length * 30 + 40),
        planets: maleficsInDusthana.map(p => p.name),
      });
    }
    
    // ── Dhana Yogas (wealth) ──────────────────────────────────────────────
    // 1. Classic Dhana: Jupiter in 2/5/9/11
    if (planets.some(p => p.name === 'Jupiter' && [2, 5, 9, 11].includes(p.house))) {
      yogas.push({
        name: 'Dhana Yoga',
        type: 'Dhana',
        description: 'Jupiter in wealth (2/11) or trine (5/9) houses',
        strength: 75,
        planets: ['Jupiter'],
      });
    }
    
    // 2. Dhana: Lord of 2nd & 11th in mutual kendra (4/10)
    const secondHouseLord = SIGN_LORDS[signNames[(ascendantSignIdx + 1) % 12]];
    const eleventhHouseLord = SIGN_LORDS[signNames[(ascendantSignIdx + 10) % 12]];
    const secondLordPlanet = planets.find(p => p.name === secondHouseLord);
    const eleventhLordPlanet = planets.find(p => p.name === eleventhHouseLord);
    
    if (secondLordPlanet && eleventhLordPlanet &&
        (kendra.includes(secondLordPlanet.house) || kendra.includes(eleventhLordPlanet.house))) {
      yogas.push({
        name: 'Dhana Yoga',
        type: 'Dhana',
        description: `Lords of 2nd (${secondHouseLord}) and 11th (${eleventhHouseLord}) related to kendra`,
        strength: 70,
        planets: [secondHouseLord, eleventhHouseLord],
      });
    }
    
    // 3. Dhana: Venus in 2nd or 9th
    if (planets.some(p => p.name === 'Venus' && [2, 9, 11].includes(p.house))) {
      yogas.push({
        name: 'Dhana Yoga',
        type: 'Dhana',
        description: 'Venus in wealth (2/11) or trine (9) houses',
        strength: 65,
        planets: ['Venus'],
      });
    }
    
    // ── Vedha Yogas (obstruction) ──────────────────────────────────────────
    // Vedha: Malefic in 8th house or aspecting 8th lord
    const eighthLord = SIGN_LORDS[signNames[(ascendantSignIdx + 7) % 12]];
    const planetsIn8th = planets.filter(p => p.house === 8);
    if (planetsIn8th.length > 0) {
      yogas.push({
        name: 'Vedha Yoga',
        type: 'Vedha',
        description: `Malefic planets (${planetsIn8th.map(p => p.name).join(', ')}) in 8th house causing obstruction`,
        strength: Math.min(100, planetsIn8th.length * 25),
        planets: planetsIn8th.map(p => p.name),
      });
    }
    
    // ── Neecha Bhanga Yogas (cancellation of debilitation) ──────────────────
    for (const dp of debilPlanets) {
      const lordName = SIGN_LORDS[dp.sign];
      const lordPlanet = planets.find(p => p.name === lordName);
      let neechaBhangaStrength = 30;
      
      // 1. Lord of debilitated sign is exalted or in own sign
      if (lordPlanet?.isExalted) {
        neechaBhangaStrength = 90;
      }
      
      // 2. Debilitated planet's enemy planet conjunct it in the same sign
      const enemyRelations: Record<string, string[]> = {
        Sun: ['Venus', 'Saturn'], Moon: [], Mars: ['Mercury'],
        Mercury: ['Moon'], Jupiter: ['Mercury', 'Venus'],
        Venus: ['Sun', 'Moon'], Saturn: ['Sun', 'Moon', 'Mars'],
      };
      const enemies = enemyRelations[dp.name] || [];
      const enemyInSameHouse = planets.some(p => 
        enemies.includes(p.name) && p.house === dp.house);
      if (enemyInSameHouse) neechaBhangaStrength = Math.max(neechaBhangaStrength, 80);
      
      // 3. Lord of debilitated planet is in 3/6/10/11 from it
      if (lordPlanet) {
        const lordDistance = (lordPlanet.house - dp.house + 12) % 12;
        if ([2, 5, 9, 10].includes(lordDistance)) {
          neechaBhangaStrength = Math.max(neechaBhangaStrength, 70);
        }
      }
      
      if (neechaBhangaStrength >= 50) {
        yogas.push({
          name: 'Neecha Bhanga',
          type: 'NeechaBhanga',
          description: `${dp.name} debilitation cancelled (strength: ${neechaBhangaStrength}%)`,
          strength: neechaBhangaStrength,
          planets: [dp.name, lordName].filter(Boolean),
        });
      }
    }
    
    // ── Other special Yogas ─────────────────────────────────────────────────
    // 1. Budha-Aditya Yoga: Sun conj Mercury (intellect)
    const sunPlanet = planets.find(p => p.name === 'Sun');
    const mercuryPlanet = planets.find(p => p.name === 'Mercury');
    if (sunPlanet && mercuryPlanet && sunPlanet.house === mercuryPlanet.house) {
      yogas.push({
        name: 'Budha-Aditya Yoga',
        type: 'Others',
        description: 'Sun-Mercury conjunction - sharp intellect, royal favour',
        strength: 70,
        planets: ['Sun', 'Mercury'],
      });
    }
    
    // 2. Amala Yoga: Benefic in 10th (clean conduct)
    if (planets.some(p => benefics.includes(p.name) && p.house === 10)) {
      const beneficIn10th = planets.filter(p => benefics.includes(p.name) && p.house === 10);
      yogas.push({
        name: 'Amala Yoga',
        type: 'Others',
        description: 'Benefic in 10th house - virtuous conduct, good reputation',
        strength: 75,
        planets: beneficIn10th.map(p => p.name),
      });
    }
    
    // 3. Kemadruma Yoga: No planet in 2nd or 12th from Moon (poverty)
    if (moonPlanet) {
      const planetNames = planets.map(p => p.name);
      const housesAroundMoon = [(moonPlanet.house % 12) + 1, ((moonPlanet.house + 10) % 12) + 1];
      const isKemadruma = !planets.some(p => housesAroundMoon.includes(p.house));
      if (isKemadruma) {
        yogas.push({
          name: 'Kemadruma Yoga',
          type: 'Others',
          description: 'No planet on either side of Moon - possible hardship',
          strength: 40,
          planets: [],
        });
      }
    }
    
    return yogas;
  }
}