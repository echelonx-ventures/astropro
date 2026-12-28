import { BadRequestException } from '@nestjs/common';
import { IsDefined, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, IsTimeZone, isTimeZone, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

/** Where something happens. Without the time zone, a time on the clock says nothing about the sky. */
export class PlaceDto {
  @IsNumber()
  @IsLatitude()
  latitude!: number;

  @IsNumber()
  @IsLongitude()
  longitude!: number;

  /** Such as Asia/Kolkata. Its history counts too: India's clocks were an hour ahead in the war. */
  @IsTimeZone()
  timeZone!: string;
}

export class DayDto extends PlaceDto {
  @IsInt()
  @Min(1900)
  @Max(2100)
  year!: number;

  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;

  @IsInt()
  @Min(1)
  @Max(31)
  day!: number;
}

/** Date and time are as on the clock at the place of birth. */
export class BirthDto extends DayDto {
  /** Left out when somebody does not know the time of birth. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(23)
  hour?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(59)
  minute?: number;
}

export type NatalChartInput = BirthDto;

export class PersonsDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => BirthDto)
  chartA!: BirthDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => BirthDto)
  chartB!: BirthDto;
}

export class CoupleDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => BirthDto)
  groom!: BirthDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => BirthDto)
  bride!: BirthDto;
}

export class MuhurtaDto extends DayDto {
  @IsString()
  @MaxLength(100)
  purpose!: string;
}

export interface Moment {
  /** The real moment. */
  at: Date;
  /** How far the clocks were ahead of UTC, in minutes. */
  offsetMinutes: number;
  /** False when only the day is known: then this is noon. */
  isTimeKnown: boolean;
  /** Clocks were set back, so this time came twice. The first one is taken. */
  isAmbiguous: boolean;
}

const isIn = (value: unknown, min: number, max: number) => typeof value === 'number' && value >= min && value <= max;

const formats = new Map<string, Intl.DateTimeFormat>();

/** What the clock of that place shows, written as if it were UTC. */
export function clockOf(at: Date, timeZone: string): Date {
  let format = formats.get(timeZone);
  if (!format) {
    const number = 'numeric' as const;
    format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: number, month: number, day: number, hour: number, minute: number, second: number });
    formats.set(timeZone, format);
  }
  const part = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
  return new Date(Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute, part.second));
}

/** Such as 05:58, to the nearest minute like almanacs do */
export const timeOf = (at: Date, timeZone: string) => clockOf(new Date(at.getTime() + 30_000), timeZone).toISOString().slice(11, 16);
/** Such as 1990-01-31 */
export const dayOf = (at: Date, timeZone: string) => clockOf(at, timeZone).toISOString().slice(0, 10);

const offsetAt = (at: number, timeZone: string) => clockOf(new Date(at), timeZone).getTime() - Math.floor(at / 1000) * 1000;

/** All moments when the clock of that place shows this: mostly one, two when it was set back, none when it was set forward. */
function momentsWhen(clock: number, timeZone: string): number[] {
  const day = 86_400_000;
  const offsets = new Set([offsetAt(clock - day, timeZone), offsetAt(clock + day, timeZone)]);
  return [...offsets].map((offset) => clock - offset).filter((at) => clockOf(new Date(at), timeZone).getTime() === clock).sort((a, b) => a - b);
}

/** Turns the clock of the place into a moment, with the rules that were in force there on that day. */
export function momentOf(input: BirthDto): Moment {
  const { year, month, day, latitude, longitude, timeZone } = input;
  const isTimeKnown = input.hour !== undefined && input.hour !== null;
  const hour = isTimeKnown ? input.hour! : 12;
  const minute = isTimeKnown ? (input.minute ?? 0) : 0;
  if (!isIn(year, 1900, 2100)) throw new BadRequestException('Please enter a year between 1900 and 2100');
  if (!isIn(latitude, -90, 90) || !isIn(longitude, -180, 180) || !isTimeZone(timeZone)) throw new BadRequestException('Please choose the place from the list');

  const clock = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (clock.getUTCMonth() !== month - 1 || clock.getUTCDate() !== day || clock.getUTCHours() !== hour || clock.getUTCMinutes() !== minute) {
    throw new BadRequestException('This date or time does not exist');
  }
  const [at, second] = momentsWhen(clock.getTime(), timeZone);
  if (at === undefined) throw new BadRequestException('This time did not exist there: the clocks were set forward that day');
  return { at: new Date(at), offsetMinutes: (clock.getTime() - at) / 60_000, isTimeKnown, isAmbiguous: second !== undefined };
}

/** The first moment of a day there. Mostly midnight; some countries set their clocks at that hour. */
export function startOfDay({ year, month, day, timeZone }: DayDto): Date {
  const midnight = Date.UTC(year, month - 1, day);
  for (let minutes = 0; minutes < 180; minutes += 15) {
    const [at] = momentsWhen(midnight + minutes * 60_000, timeZone);
    if (at !== undefined) return new Date(at);
  }
  throw new BadRequestException('This date does not exist there');
}
