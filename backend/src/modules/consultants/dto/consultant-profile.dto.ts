import { KycDocumentType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsTimeZone,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Currencies that the payment gateways are set up to take. */
const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'INR'];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class AvailabilityWindowDto {
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number;

  @Matches(TIME, { message: 'startTime must be HH:MM' })
  startTime: string;

  @Matches(TIME, { message: 'endTime must be HH:MM' })
  endTime: string;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;
}

export class AvailabilityExceptionDto {
  @IsDateString()
  date: string;

  @IsBoolean()
  isAvailable: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class UpdateAvailabilityDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AvailabilityWindowDto)
  availability: AvailabilityWindowDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(366)
  @ValidateNested({ each: true })
  @Type(() => AvailabilityExceptionDto)
  exceptions?: AvailabilityExceptionDto[];

  /** The hours are clock times in this timezone, which is kept on the user. */
  @IsOptional()
  @IsTimeZone()
  timezone?: string;
}

/**
 * What consultants may change about themselves. Verification status, ratings
 * and counters are deliberately absent: only admins and the system set those.
 */
export class UpdateConsultantDto {
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  bio?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  tagline?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(80)
  yearsOfExperience?: number;

  /** Price of one session, in `currency`. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1000000)
  consultationFee?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1000000)
  hourlyRate?: number;

  @IsOptional()
  @IsIn(SUPPORTED_CURRENCIES)
  currency?: string;

  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(240)
  appointmentDurationMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  maxDailyAppointments?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(720)
  cancellationPolicyHours?: number;

  @IsOptional()
  @IsBoolean()
  isAvailable?: boolean;
}

export class CreateConsultantDto extends UpdateConsultantDto {
  /** A field of this site; the service checks it. */
  @IsString()
  @MaxLength(40)
  domain: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1000000)
  declare consultationFee: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  licenseNumber?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  specialties?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => AvailabilityWindowDto)
  availability?: AvailabilityWindowDto[];

  @IsOptional()
  @IsTimeZone()
  timezone?: string;
}

export class IdentityDocumentDto {
  @IsEnum(KycDocumentType)
  documentType: KycDocumentType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  documentNumber: string;
}

export class ReviewResponseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  comment: string;
}

export class ReviewDecisionDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class RejectConsultantDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class BankDetailsDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  accountName: string;

  /** Account number or IBAN. */
  @Matches(/^[A-Za-z0-9 -]{4,42}$/, { message: 'accountNumber must be an account number or IBAN' })
  accountNumber: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  bankName: string;

  /** IFSC, SWIFT/BIC, routing number or sort code. */
  @Matches(/^[A-Za-z0-9 -]{4,20}$/, { message: 'bankCode must be an IFSC, SWIFT, routing or sort code' })
  bankCode: string;
}

export class RequestPayoutDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(10_000_000)
  amount: number;

  /** Only needed after changing currency: earnings stay in the one they were paid in. */
  @IsOptional()
  @IsIn(SUPPORTED_CURRENCIES)
  currency?: string;

  @ValidateNested()
  @Type(() => BankDetailsDto)
  @IsDefined()
  bankDetails: BankDetailsDto;
}
