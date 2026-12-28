import { Injectable } from '@nestjs/common';
import { ChartService, NatalChartInput } from './chart.service';
import { AstrologyConfigService } from './astrology-config.service';

export interface DailyHoroscope {
  date: string;
  sunSign: string;
  moonSign: string;
  overall: string;
  love: string;
  career: string;
  health: string;
  finance: string;
  luckyNumber: number;
  luckyColor: string;
  advice: string;
  /** Null if the time of birth is unknown */
  currentMahadasha: string | null;
  currentAntardasha: string | null;
}

export interface WeeklyHoroscope {
  weekStart: string;
  weekEnd: string;
  sunSign: string;
  overview: string;
  dailyReadings: {
    date: string;
    mood: string;
    focus: string;
    energy: 'high' | 'medium' | 'low';
  }[];
  /** Null if the time of birth is unknown */
  currentMahadasha: string | null;
  currentAntardasha: string | null;
}

export interface MonthlyHoroscope {
  month: string;
  year: number;
  sunSign: string;
  moonSign: string;
  overview: string;
  themes: {
    love: string;
    career: string;
    health: string;
    finance: string;
  };
  weeklyPhases: {
    week: number;
    theme: string;
    advice: string;
    favorable: boolean;
  }[];
  luckyDays: string[];
  luckyNumber: number;
  luckyColor: string;
  /** Null if the time of birth is unknown */
  currentMahadasha: string | null;
  currentAntardasha: string | null;
}

@Injectable()
export class HoroscopeService {
  constructor(
    private readonly chartService: ChartService,
    private readonly config: AstrologyConfigService,
  ) {}

  getDailyHoroscope(chartInput: NatalChartInput): DailyHoroscope {
    const chart = this.chartService.computeBirthChart(chartInput);
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];

    // Simplified: based on Moon's current transit (we'll use natal Moon for now)
    const moonSign = chart.moonSign;

    // Generate deterministic "random" values based on date + sign
    const seed = this.getSeed(dateStr + moonSign);
    const overall = this.getOverallReading(seed);
    const love = this.getLoveReading(seed);
    const career = this.getCareerReading(seed);
    const health = this.getHealthReading(seed);
    const finance = this.getFinanceReading(seed);

    return {
      date: dateStr,
      sunSign: chart.sunSign,
      moonSign: chart.moonSign,
      overall,
      love,
      career,
      health,
      finance,
      luckyNumber: (seed % 9) + 1,
      luckyColor: this.getLuckyColor(seed),
      advice: this.getAdvice(seed),
      currentMahadasha: chart.vimshottariDasha?.currentMahadasha ?? null,
      currentAntardasha: chart.vimshottariDasha?.currentAntardasha ?? null,
    };
  }

  getWeeklyHoroscope(chartInput: NatalChartInput): WeeklyHoroscope {
    const chart = this.chartService.computeBirthChart(chartInput);
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - now.getDay()); // Sunday
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);

    // Cap the number of daily readings by the configured horoscopeLimit
    const limit = this.config.get('horoscopeLimit');
    const dailyReadings: WeeklyHoroscope['dailyReadings'] = [];
    for (let i = 0; i < limit; i++) {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + i);
      const dateStr = date.toISOString().split('T')[0];
      const seed = this.getSeed(dateStr + chart.moonSign);

      dailyReadings.push({
        date: dateStr,
        mood: this.getMoodReading(seed),
        focus: this.getFocusReading(seed),
        energy: this.getEnergyLevel(seed),
      });
    }

    return {
      weekStart: weekStart.toISOString().split('T')[0],
      weekEnd: weekEnd.toISOString().split('T')[0],
      sunSign: chart.sunSign,
      overview: this.getWeeklyOverview(this.getSeed(weekStart.toISOString() + chart.moonSign)),
      dailyReadings,
      currentMahadasha: chart.vimshottariDasha?.currentMahadasha ?? null,
      currentAntardasha: chart.vimshottariDasha?.currentAntardasha ?? null,
    };
  }

  getMonthlyHoroscope(chartInput: NatalChartInput): MonthlyHoroscope {
    const chart = this.chartService.computeBirthChart(chartInput);
    const now = new Date();
    const year = now.getFullYear();
    const monthIndex = now.getMonth(); // 0-based
    const monthName = new Date(year, monthIndex, 1).toLocaleString('en-US', { month: 'long' });

    const seed = this.getSeed(`${year}-${monthIndex + 1}-${chart.moonSign}`);

    // Cap weekly phases by the configured horoscopeLimit
    const phaseLimit = Math.min(this.config.get('horoscopeLimit'), 4);
    const weeklyPhases: MonthlyHoroscope['weeklyPhases'] = [];
    for (let w = 1; w <= phaseLimit; w++) {
      const phaseSeed = this.getSeed(`${seed}-w${w}`);
      weeklyPhases.push({
        week: w,
        theme: this.getMonthlyPhaseTheme(phaseSeed),
        advice: this.getAdvice(phaseSeed),
        favorable: phaseSeed % 5 !== 0,
      });
    }

    // 2-3 favorable weekdays (Mon=1 .. Sun=0) in the month
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const luckyDays: string[] = [];
    for (const offset of [0, 3, 6]) {
      const d = new Date(year, monthIndex, 1 + ((seed + offset) % 28));
      luckyDays.push(dayNames[d.getDay()]);
    }

    return {
      month: monthName,
      year,
      sunSign: chart.sunSign,
      moonSign: chart.moonSign,
      overview: this.getMonthlyOverview(seed),
      themes: {
        love: this.getLoveReading(seed),
        career: this.getCareerReading(seed),
        health: this.getHealthReading(seed),
        finance: this.getFinanceReading(seed),
      },
      weeklyPhases,
      luckyDays: [...new Set(luckyDays)],
      luckyNumber: (seed % 9) + 1,
      luckyColor: this.getLuckyColor(seed),
      currentMahadasha: chart.vimshottariDasha?.currentMahadasha ?? null,
      currentAntardasha: chart.vimshottariDasha?.currentAntardasha ?? null,
    };
  }

  private getSeed(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
  }

  private getOverallReading(seed: number): string {
    const readings = [
      'A day of opportunities. Stay alert and seize what comes your way.',
      'Quiet energy favors introspection. Use this time for planning.',
      'Social connections bring unexpected benefits today.',
      'Focus on details. Small actions lead to big results.',
      'Creative energy is high. Channel it into productive outlets.',
      'Balance is key. Avoid extremes in any direction.',
      'A day for completion. Tie up loose ends and move forward.',
    ];
    return readings[seed % readings.length];
  }

  private getLoveReading(seed: number): string {
    const readings = [
      'Romance is in the air. Express your feelings openly.',
      'Quality time with loved ones brings deep satisfaction.',
      'Single? You may attract attention from an unexpected source.',
      'Communication is key. Listen more than you speak.',
      'A gesture of kindness strengthens bonds today.',
      'Keep relationships light. Avoid heavy discussions.',
    ];
    return readings[seed % readings.length];
  }

  private getCareerReading(seed: number): string {
    const readings = [
      'Work opportunities arise. Be ready to showcase your skills.',
      'Collaboration brings success. Team efforts are favored.',
      'Take initiative. Leadership qualities are noticed today.',
      'Focus on long-term goals. Daily tasks align with bigger picture.',
      'Learning opportunities present themselves. Stay curious.',
      'Networking pays off. Connect with colleagues.',
      'Complete pending tasks. Fresh starts come tomorrow.',
    ];
    return readings[seed % readings.length];
  }

  private getHealthReading(seed: number): string {
    const readings = [
      'Energy levels are high. Channel it into physical activity.',
      'Rest and recovery are important. Listen to your body.',
      'Mind-body connection is strong. Meditation helps.',
      'Stay hydrated and eat light. Your digestion may be slow.',
      'Outdoor time recharges you. Get some fresh air.',
      'Stress management is key. Take breaks when needed.',
    ];
    return readings[seed % readings.length];
  }

  private getFinanceReading(seed: number): string {
    const readings = [
      'Financial opportunities appear. Evaluate carefully before committing.',
      'Save where possible. Windfalls are unlikely today.',
      'Investment decisions favor caution. Research first.',
      'Bargains and deals may come your way. Negotiate well.',
      'Review your budget. Small adjustments yield big savings.',
      'Generosity brings returns. Share what you can.',
    ];
    return readings[seed % readings.length];
  }

  private getLuckyColor(seed: number): string {
    const colors = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'White', 'Gold'];
    return colors[seed % colors.length];
  }

  private getAdvice(seed: number): string {
    const advices = [
      'Trust your intuition today. It will guide you correctly.',
      'Patience is a virtue. Things unfold in perfect timing.',
      'Take time to appreciate what you have, not just what you want.',
      'Action beats perfection. Move forward even if unsure.',
      'Ask for help when needed. Strength is in vulnerability.',
      'Clear your space. External order brings internal calm.',
      'Forgive quickly. Holding grudges weighs you down.',
    ];
    return advices[seed % advices.length];
  }

  private getMoodReading(seed: number): string {
    const moods = ['Optimistic', 'Calm', 'Energetic', 'Reflective', 'Creative', 'Determined', 'Peaceful'];
    return moods[seed % moods.length];
  }

  private getFocusReading(seed: number): string {
    const focuses = [
      'Personal growth', 'Career advancement', 'Relationships', 'Health',
      'Finances', 'Creativity', 'Spirituality', 'Learning',
    ];
    return focuses[seed % focuses.length];
  }

  private getEnergyLevel(seed: number): 'high' | 'medium' | 'low' {
    const levels: Array<'high' | 'medium' | 'low'> = ['high', 'medium', 'low'];
    return levels[seed % 3];
  }

  private getMonthlyOverview(seed: number): string {
    const overviews = [
      'A month of steady build-up. Plant seeds now; harvest comes later.',
      'Dynamic month. Opportunities arrive fast — act with clarity.',
      'A reflective month. Review past decisions and adjust course.',
      'Relationships take centre stage. Nurture what matters most.',
      'Career momentum grows. Your efforts become visible to others.',
      'A creative month. Express yourself; new ideas bring gains.',
      'Financial focus. Watch spending and plan for stability.',
      'Health and vitality improve. Build sustainable routines.',
    ];
    return overviews[seed % overviews.length];
  }

  private getMonthlyPhaseTheme(seed: number): string {
    const themes = [
      'Opening new doors',
      'Building foundations',
      'Deepening commitments',
      'Review and refine',
      'Rest and recalibrate',
      'Pushing forward',
      'Connecting and networking',
      'Consolidating gains',
    ];
    return themes[seed % themes.length];
  }

  private getWeeklyOverview(seed: number): string {
    const overviews = [
      'A week of transformation. Embrace change and growth.',
      'Steady progress. Small wins accumulate into big results.',
      'Social week. Connections and networks strengthen.',
      'Rest and restore. Energy returns after proper rest.',
      'Creative breakthrough. Ideas flow easily.',
      'Balance week. Harmonize work and personal life.',
    ];
    return overviews[seed % overviews.length];
  }
}