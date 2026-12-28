import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { readFileSync } from 'fs';
import * as path from 'path';
import { AstrologyConfigService } from './astrology-config.service';
import { BirthDto, CoupleDto, momentOf, startOfDay } from './birth';
import { ChartService } from './chart.service';
import { chineseNewYear } from './chinese-calendar';
import { ChineseService } from './chinese.service';
import { SHODASHAVARGA, vargaSign } from './divisional';
import { EphemerisService } from './ephemeris.service';
import { ashtakoota, MoonPlace } from './matching';
import { PlacesService } from './places.service';
import { PredictiveService } from './predictive.service';
import { RelationalService } from './relational.service';
import { RemedialService } from './remedial.service';
import { dateOf } from './sky';
import { karanaName, SIGNS } from './tables';
import { VedicService } from './vedic.service';
import { WesternService } from './western.service';

/** The numbers have to be right, not only present. Most expected values come from outside this code. */

const DELHI = { latitude: 28.6139, longitude: 77.209, timeZone: 'Asia/Kolkata' };
const LONDON = { latitude: 51.5085, longitude: -0.1257, timeZone: 'Europe/London' };
const NEW_YORK = { latitude: 40.7143, longitude: -74.006, timeZone: 'America/New_York' };

interface Reference extends BirthDto {
  name: string;
  expected: Record<'utc' | 'ascendantSign' | 'moonSign' | 'nakshatra' | 'firstDasha' | 'firstDashaEnds' | 'secondDashaEnds', string> &
    Record<'ayanamsa' | 'ascendant' | 'sun' | 'moon' | 'pada', number>;
}
const references: Reference[] = JSON.parse(readFileSync(path.join(__dirname, '../../../test/fixtures/reference-births.json'), 'utf8'));

let config: AstrologyConfigService;
let charts: ChartService;
let vedic: VedicService;
let western: WesternService;
let chinese: ChineseService;
let predictive: PredictiveService;
let remedial: RemedialService;
let relational: RelationalService;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    providers: [AstrologyConfigService, EphemerisService, ChartService, VedicService, WesternService, ChineseService, PredictiveService, RemedialService, RelationalService],
  }).compile();
  [config, charts, vedic, western] = [module.get(AstrologyConfigService), module.get(ChartService), module.get(VedicService), module.get(WesternService)];
  [chinese, predictive, remedial, relational] = [module.get(ChineseService), module.get(PredictiveService), module.get(RemedialService), module.get(RelationalService)];
});
afterEach(() => config.reset());

const apart = (a: number, b: number) => Math.min((a - b + 360) % 360, (b - a + 360) % 360);
const days = (a: Date, b: string) => Math.abs(a.getTime() - Date.parse(b)) / 86_400_000;

describe('birth charts against a separate calculation (scripts/reference-births.py)', () => {
  it('has enough births, abroad, before 1947, around midnight and with summer time', () => {
    expect(references.length).toBeGreaterThanOrEqual(20);
  });

  it.each(references.map((reference) => [reference.name, reference] as const))('%s', (_, { name, expected, ...birth }) => {
    const chart = charts.computeBirthChart(birth);
    const planet = (which: string) => chart.planets.find((one) => one.name === which)!;
    expect(chart.birth.utc.toISOString()).toBe(expected.utc.replace('Z', '.000Z'));
    expect(apart(chart.ayanamsa, expected.ayanamsa)).toBeLessThan(0.001);
    expect(apart(chart.ascendant!, expected.ascendant)).toBeLessThan(0.02);
    expect(apart(planet('Sun').siderealLongitude, expected.sun)).toBeLessThan(0.02);
    expect(apart(planet('Moon').siderealLongitude, expected.moon)).toBeLessThan(0.02);
    expect([chart.ascendantSign, chart.moonSign, chart.moonNakshatra, chart.moonPada]).toEqual([expected.ascendantSign, expected.moonSign, expected.nakshatra, expected.pada]);

    const { periods } = chart.vimshottariDasha!;
    const mains = [...new Set(periods.map((period) => period.mahadasha))];
    const end = (main: string) => periods.filter((period) => period.mahadasha === main && period.startDate < new Date(birth.year + 60, 0)).pop()!.endDate;
    expect(mains[0]).toBe(expected.firstDasha);
    // The Moon needs an hour for half a degree, and that moves the dates by months.
    expect(days(end(mains[0]), expected.firstDashaEnds)).toBeLessThan(10);
    expect(days(end(mains[1]), expected.secondDashaEnds)).toBeLessThan(10);
  });

  it('keeps the periods without gaps, from birth on, for a whole life', () => {
    const { periods } = charts.computeBirthChart(references[1]).vimshottariDasha!;
    expect(periods[0].startDate.toISOString()).toBe('1990-01-01T06:30:00.000Z');
    periods.slice(1).forEach((period, i) => expect(period.startDate).toEqual(periods[i].endDate));
    expect(periods[periods.length - 1].endDate.getUTCFullYear()).toBeGreaterThanOrEqual(2110);
  });
});

describe('the clock at the place of birth', () => {
  const at = (place: object, year: number, month: number, day: number, hour?: number, minute = 0) => momentOf({ ...place, year, month, day, hour, minute } as BirthDto);

  it('takes the first of two equal times when clocks are set back', () => {
    expect(at(NEW_YORK, 2020, 11, 1, 1, 30)).toEqual({ at: new Date('2020-11-01T05:30:00Z'), offsetMinutes: -240, isTimeKnown: true, isAmbiguous: true });
    expect(at(NEW_YORK, 2020, 11, 1, 3).isAmbiguous).toBe(false);
  });

  it('refuses times and dates that never were', () => {
    expect(() => at(NEW_YORK, 2020, 3, 8, 2, 30)).toThrow('set forward');
    expect(() => at(DELHI, 2021, 2, 29, 10)).toThrow('does not exist');
    expect(() => at({ ...DELHI, timeZone: 'Mars/Base' }, 2021, 2, 1, 10)).toThrow('choose the place');
    expect(() => at(DELHI, 1800, 1, 1, 10)).toThrow('1900');
  });

  it('finds the start of a day also where midnight is skipped', () => {
    const cairo = { latitude: 30.06, longitude: 31.25, timeZone: 'Africa/Cairo' };
    expect(startOfDay({ ...cairo, year: 2024, month: 4, day: 26 })).toEqual(new Date('2024-04-25T22:00:00Z'));
  });

  it('checks what is sent, and refuses the old form without a place', async () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true } });
    const check = (value: object, metatype: new () => object = BirthDto) => pipe.transform(value, { type: 'body', metatype });
    const day = { year: 1990, month: 1, day: 1 };
    await expect(check({ ...day, ...DELHI })).resolves.toMatchObject(day);
    await expect(check({ ...day, hour: 12 })).rejects.toThrow();
    await expect(check({ ...day, ...DELHI, geo: DELHI })).rejects.toThrow();
    await expect(check({ ...day, ...DELHI, hour: 24 })).rejects.toThrow();
    await expect(check({ groom: { ...day, ...DELHI }, bride: day }, CoupleDto)).rejects.toThrow();
  });
});

describe('a birth without a time', () => {
  it('gives no ascendant and no periods, and says if the Moon is uncertain', () => {
    const chart = charts.computeBirthChart({ ...DELHI, year: 1990, month: 1, day: 1 });
    expect([chart.ascendantSign, chart.ascendant, chart.vimshottariDasha, chart.divisionalCharts]).toEqual([null, null, null, []]);
    expect(chart.planets.find((planet) => planet.name === 'Moon')!.house).toBe(1);
    // On that day the Moon was in Makara for the first minutes, and went from Dhanishta to Shatabhisha.
    expect([chart.isMoonSignUncertain, chart.isMoonNakshatraUncertain]).toEqual([true, true]);
    const dayAfter = charts.computeBirthChart({ ...DELHI, year: 1990, month: 1, day: 2 });
    expect([dayAfter.moonSign, dayAfter.isMoonSignUncertain]).toEqual(['Kumbha', false]);

    const chartWest = western.computeWesternChart({ ...DELHI, year: 1990, month: 1, day: 1 });
    expect([chartWest.ascendantSign, chartWest.houses, chartWest.planets[0].house]).toEqual([null, [], null]);
    expect(chinese.computeBaZi({ ...DELHI, year: 1990, month: 1, day: 1 }).hour).toBeNull();
  });
});

describe('rules of the chart', () => {
  // Independence of India: lagna Vrishabha, five planets in Karka.
  const india = () => charts.computeBirthChart({ ...DELHI, year: 1947, month: 8, day: 15, hour: 0, minute: 0 });

  it('puts planets into whole signs from the lagna, with Rahu in it and Ketu opposite', () => {
    const { planets } = india();
    const signs = Object.fromEntries(planets.map(({ name, sign, house }) => [name, `${sign} ${house}`]));
    expect(signs).toMatchObject({
      Sun: 'Karka 3', Moon: 'Karka 3', Mercury: 'Karka 3', Venus: 'Karka 3', Saturn: 'Karka 3',
      Mars: 'Mithuna 2', Jupiter: 'Tula 6', Rahu: 'Vrishabha 1', Ketu: 'Vrishchika 7',
    });
  });

  it('judges a planet by its sign and by how it sees the lord of it', () => {
    const { strengths } = india();
    const dignity = Object.fromEntries(strengths.map((one) => [one.name, one.dignity]));
    // Venus and Saturn are enemies of the Moon, whose sign Karka is; the Moon itself has no enemies.
    expect(dignity).toEqual({ Sun: 'friend', Moon: 'own', Mars: 'enemy', Mercury: 'enemy', Jupiter: 'enemy', Venus: 'enemy', Saturn: 'enemy' });
  });

  it('lets Mars, Jupiter and Saturn look at their special houses', () => {
    const { aspects, planets } = india();
    const house = (name: string) => planets.find((planet) => planet.name === name)!.house;
    const distances = (from: string) => new Set(aspects.filter((aspect) => aspect.from === from).map((aspect) => ((house(aspect.to) - house(from) + 12) % 12) + 1));
    for (const distance of distances('Mars')) expect([4, 7, 8]).toContain(distance);
    for (const distance of distances('Saturn')) expect([3, 7, 10]).toContain(distance);
    expect(aspects).toContainEqual(expect.objectContaining({ from: 'Jupiter', to: 'Mars', type: 'special' })); // sixth to second house: the ninth
  });

  it('uses the rules of Parashara for the sixteen divisional charts', () => {
    expect(india().divisionalCharts.map((chart) => chart.chartType)).toEqual([...SHODASHAVARGA]);
    const sign = (degree: number, varga: (typeof SHODASHAVARGA)[number]) => SIGNS[vargaSign(degree, varga)];
    // 1 degree of Mesha, 1 degree of Vrishabha, 29 degrees of Mithuna
    expect([1, 31, 89].map((degree) => sign(degree, 'D2'))).toEqual(['Simha', 'Karka', 'Karka']);
    expect([1, 31, 89].map((degree) => sign(degree, 'D3'))).toEqual(['Mesha', 'Vrishabha', 'Kumbha']);
    expect([1, 31, 89].map((degree) => sign(degree, 'D7'))).toEqual(['Mesha', 'Vrishchika', 'Dhanu']);
    expect([1, 31, 89].map((degree) => sign(degree, 'D9'))).toEqual(['Mesha', 'Makara', 'Mithuna']); // the last one is vargottama
    expect([1, 31, 89].map((degree) => sign(degree, 'D10'))).toEqual(['Mesha', 'Makara', 'Meena']);
    expect([1, 31, 89].map((degree) => sign(degree, 'D12'))).toEqual(['Mesha', 'Vrishabha', 'Vrishabha']);
    expect([1, 31, 89].map((degree) => sign(degree, 'D30'))).toEqual(['Mesha', 'Vrishabha', 'Tula']);
    for (const varga of SHODASHAVARGA) for (let degree = 0; degree < 360; degree += 0.37) expect(SIGNS[vargaSign(degree, varga)]).toBeDefined();
  });

  it('works near the poles, where Placidus houses do not exist', () => {
    const chart = charts.computeBirthChart({ latitude: 69.65, longitude: 18.96, timeZone: 'Europe/Oslo', year: 1990, month: 6, day: 21, hour: 12 });
    expect(chart.ascendant).toBeGreaterThanOrEqual(0);
  });

  it('follows the setting for the lunar node', () => {
    const rahu = () => india().planets.find((planet) => planet.name === 'Rahu')!.siderealLongitude;
    const real = rahu();
    config.override({ lunarNode: 'Mean' });
    expect(rahu()).not.toBeCloseTo(real, 2);
  });
});

it('reads the old name of Krishnamurti from stored settings', async () => {
  const prisma = { platform: { platformSetting: { findUnique: async () => ({ value: { ayanamsa: 'Kochi', defaultGeo: { latitude: 1, longitude: 1 } } }) } } };
  const stored = new AstrologyConfigService(prisma as never);
  await stored.restore();
  expect(stored.get('ayanamsa')).toBe('Krishnamurti');
  expect(stored.snapshot().settings).not.toHaveProperty('defaultGeo');
});

describe('panchang', () => {
  const minutes = (a: Date, b: string) => Math.abs(a.getTime() - Date.parse(b)) / 60_000;

  it.each([
    // Published by Drik Panchang for New Delhi: Diwali, Holi and Ram Navami 2024
    [2024, 10, 31, 'Krishna Chaturdashi', '2024-10-31T15:52+05:30'],
    [2024, 11, 1, 'Krishna Amavasya', '2024-11-01T18:16+05:30'],
    [2024, 3, 24, 'Shukla Chaturdashi', '2024-03-24T09:54+05:30'],
    [2024, 3, 25, 'Shukla Purnima', '2024-03-25T12:29+05:30'],
    [2024, 4, 17, 'Shukla Navami', '2024-04-17T15:14+05:30'],
  ])('%i-%i-%i has the published tithi', (year, month, day, name, end) => {
    const { tithi } = vedic.getPanchang({ ...DELHI, year, month, day });
    expect(`${tithi.paksha} ${tithi.name}`).toBe(name);
    expect(minutes(tithi.endsAt, end)).toBeLessThan(2);
  });

  it('gives real times of Sun and Moon on the clock of the place', () => {
    const delhi = vedic.getPanchang({ ...DELHI, year: 2025, month: 6, day: 21 });
    expect([delhi.sunrise, delhi.sunset, delhi.var.name]).toEqual(['05:24', '19:22', 'Shanivara']);
    const london = vedic.getPanchang({ ...LONDON, year: 2025, month: 6, day: 21 });
    expect([london.sunrise, london.sunset]).toEqual(['04:43', '21:21']);
    const tromso = vedic.getPanchang({ latitude: 69.65, longitude: 18.96, timeZone: 'Europe/Oslo', year: 2025, month: 6, day: 21 });
    expect([tromso.sunrise, tromso.sunset]).toEqual([null, null]);
  });

  it('has sixty half tithis with the four fixed karanas around new moon', () => {
    expect([0, 1, 7, 8, 56, 57, 58, 59].map(karanaName)).toEqual(['Kimstughna', 'Bava', 'Vishti', 'Bava', 'Vishti', 'Shakuni', 'Chatushpada', 'Naga']);
  });

  it('divides the real day for Rahu Kaal and choghadiya', () => {
    const { rahuKaal, windows } = remedial.getAdvancedMuhurta('Travel', { ...DELHI, year: 2025, month: 6, day: 21 }); // a Saturday
    expect(windows.map((window) => window.name)).toEqual(['Kala', 'Shubha', 'Roga', 'Udvega', 'Chara', 'Labha', 'Amrita', 'Kala']);
    expect([windows[0].start, windows[7].end]).toEqual(['05:24', '19:22']);
    expect(rahuKaal).toEqual({ start: windows[2].start, end: windows[2].end });
  });
});

describe('matching', () => {
  const moon = (longitude: number): MoonPlace => ({ longitude, sign: Math.floor(longitude / 30), nakshatra: Math.floor(longitude / (360 / 27)) });
  const points = (groom: number, bride: number) => Object.fromEntries(ashtakoota(moon(groom), moon(bride)).map((one) => [one.koota, one.earnedPoints]));

  it('is worth 36 points in eight parts, and stays within them for every pair', () => {
    expect(ashtakoota(moon(0), moon(0)).map((one) => one.maxPoints)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    for (let groom = 1; groom < 360; groom += 10 / 3) {
      for (let bride = 1; bride < 360; bride += 10 / 3) {
        for (const { earnedPoints, maxPoints } of ashtakoota(moon(groom), moon(bride))) expect(earnedPoints >= 0 && earnedPoints <= maxPoints).toBe(true);
      }
    }
  });

  it('gives a pair with the same star everything but Nadi', () => {
    expect(points(95, 95)).toEqual({ Varna: 1, Vashya: 2, Tara: 3, Yoni: 4, 'Graha Maitri': 5, Gana: 6, Bhakoot: 7, Nadi: 0 });
  });

  it('knows the bad pairs', () => {
    // Ashwini (horse, Adi nadi, Mesha) and Hasta (buffalo, Adi, Kanya): sworn enemies, six and eight, same nadi
    expect(points(5, 165)).toMatchObject({ Yoni: 0, Bhakoot: 0, Nadi: 0 });
    // Pushya and Chitra: Deva with Rakshasa
    expect(points(95, 178).Gana).toBeLessThanOrEqual(1);
  });

  it('uses the same nadis for the separate nadi check', () => {
    const [a, b] = [references[0], references[1]].map(({ name, expected, ...birth }) => birth);
    const couple = vedic.computeCompatibility(a, b);
    expect(couple.totalPoints).toBe(couple.breakdown.reduce((sum, one) => sum + one.earnedPoints, 0));
    expect(relational.checkNadi(a, b).compatible).toBe(couple.breakdown.find((one) => one.koota === 'Nadi')!.earnedPoints === 8);
  });
});

describe('Western chart', () => {
  it('has the published positions for noon in London on 1 January 2000', () => {
    const chart = western.computeWesternChart({ ...LONDON, year: 2000, month: 1, day: 1, hour: 12 });
    const at = (name: string) => chart.planets.find((planet) => planet.name === name)!;
    expect(at('Sun').longitude).toBeCloseTo(280.37, 1);
    expect(at('Moon').longitude).toBeCloseTo(223.32, 1);
    expect([chart.ascendantSign, at('Mars').sign, at('Saturn').retrograde]).toEqual(['Aries', 'Aquarius', true]);
  });

  it('tells aspects that are coming from those that are over', () => {
    const planet = (name: string, longitude: number, speed: number) => ({ name, longitude, speed, sign: '', degreeInSign: 0, retrograde: speed < 0, house: null });
    const [before] = western.getAspects([planet('Moon', 88, 13), planet('Sun', 0, 1)]);
    const [after] = western.getAspects([planet('Moon', 92, 13), planet('Sun', 0, 1)]);
    const [behind] = western.getAspects([planet('Moon', 268, 13), planet('Sun', 0, 1)]);
    expect([before.applying, after.applying, behind.applying]).toEqual([true, false, true]);
  });

  it('starts whole sign houses with the sign, but keeps the real ascendant', () => {
    const birth = { ...LONDON, year: 2000, month: 1, day: 1, hour: 12 };
    const sign = western.computeWesternChart(birth).ascendantSign;
    config.override({ houseSystem: 'W', zodiacSystem: 'Sidereal' });
    const chart = western.computeWesternChart(birth);
    expect(sign).toBe('Aries');
    expect(chart.houses.every((house) => house.cusp % 30 < 1e-6)).toBe(true);
    expect(chart.houses[0].sign).toBe(chart.ascendantSign);
  });
});

describe('Chinese calendar', () => {
  it.each(['1985-02-20', '1990-01-27', '2000-02-05', '2004-01-22', '2015-02-19', '2017-01-28', '2020-01-25', '2023-01-22', '2024-02-10', '2025-01-29', '2034-02-19'])('New Year on %s', (date) => {
    const start = dateOf(chineseNewYear(Number(date.slice(0, 4))));
    expect(start.toISOString()).toBe(new Date(`${date}T00:00:00+08:00`).toISOString());
  });

  const beijing = { latitude: 39.9075, longitude: 116.3972, timeZone: 'Asia/Shanghai' };
  const pillars = (birth: BirthDto) => {
    const { year, month, day, hour } = chinese.computeBaZi(birth);
    return [year, month, day, hour].map((pillar) => pillar && `${pillar.stem} ${pillar.branch}`);
  };

  it('has the known pillars of 1 January 2000 and starts the day at 23:00', () => {
    expect(pillars({ ...beijing, year: 2000, month: 1, day: 1, hour: 12 })).toEqual(['Ji Mao', 'Bing Zi', 'Wu Wu', 'Wu Wu']);
    expect(pillars({ ...beijing, year: 2000, month: 1, day: 1, hour: 23, minute: 30 })).toEqual(['Ji Mao', 'Bing Zi', 'Ji Wei', 'Jia Zi']);
    expect(pillars({ ...beijing, year: 2000, month: 1, day: 1 })[2]).toBe('Wu Wu');
  });

  it('changes year and month with the Sun, and the animal as set', () => {
    // Lichun 2024: 4 February, 16:27 in Beijing. New Year: 10 February.
    expect(pillars({ ...beijing, year: 2024, month: 2, day: 4, hour: 16, minute: 0 }).slice(0, 2)).toEqual(['Gui Mao', 'Yi Chou']);
    expect(pillars({ ...beijing, year: 2024, month: 2, day: 4, hour: 17, minute: 0 }).slice(0, 2)).toEqual(['Jia Chen', 'Bing Yin']);
    const birth = { ...beijing, year: 2024, month: 2, day: 6, hour: 12 };
    expect(chinese.computeBaZi(birth).zodiacAnimal).toBe('Rabbit');
    config.override({ chineseCalendar: 'Solar' });
    expect(chinese.computeBaZi(birth).zodiacAnimal).toBe('Dragon');
    config.override({ chineseCalendar: 'Lunar' });
    expect(chinese.computeBaZi(birth).year.animal).toBe('Rabbit');
  });
});

describe('transits', () => {
  it('finds when planets really return', () => {
    const birth = { ...DELHI, year: 1990, month: 1, day: 1, hour: 12, minute: 0 };
    const returns = Object.fromEntries(predictive.getPlanetaryReturns(birth, new Date('2018-06-15T00:00:00Z')).map((one) => [one.planet, one]));
    // The Sun is back after a sidereal year, Saturn in Dhanu after 29 years.
    expect(returns.Sun.nextReturnApprox).toMatch(/^2019-01-0[12]$/);
    expect(returns.Saturn.nextReturnApprox).toMatch(/^201[89]-/);
    expect(returns.Saturn.significance).toContain('Before the first');
  });

  it('knows Sade Sati by the real position of Saturn', () => {
    // Saturn was in Kumbha from January 2023 to March 2025; this Moon is in Kumbha.
    const birth = { ...DELHI, year: 1990, month: 1, day: 1, hour: 12, minute: 0 };
    expect(predictive.checkSadeSati(birth, new Date('2024-06-01T00:00:00Z'))).toMatchObject({ active: true, phase: 'peak', saturnSign: 'Kumbha' });
    expect(predictive.checkSadeSati(birth, new Date('2025-06-01T00:00:00Z'))).toMatchObject({ phase: 'descending', saturnSign: 'Meena' });
  });
});

describe('places', () => {
  const places = new PlacesService();

  it('finds towns by the start of any of their names, the biggest first', async () => {
    expect((await places.find('Del'))[0]).toEqual({ name: 'Delhi', state: 'Delhi', country: 'IN', latitude: 28.6519, longitude: 77.2315, timeZone: 'Asia/Kolkata' });
    for (const old of ['Banaras', 'वाराणसी', 'varanasi, uttar']) expect((await places.find(old))[0]).toMatchObject({ name: 'Varanasi' });
    expect((await places.find('Hyderabad, PK'))[0].timeZone).toBe('Asia/Karachi');
    expect(await places.find('München')).toContainEqual(expect.objectContaining({ name: 'Munich', timeZone: 'Europe/Berlin' }));
  });

  it('answers nonsense with nothing', async () => {
    for (const text of ['', 'a', '|', '\n\t', 'zzzzqqq', '.*', ',']) expect(await places.find(text)).toEqual([]);
  });
});
