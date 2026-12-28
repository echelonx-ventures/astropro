import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDate, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { DateRangeQueryDto } from '../../../common/dto/page-query.dto';

export class CreateAppointmentDto {
  @IsString()
  @MaxLength(64)
  consultantId: string;

  @Type(() => Date)
  @IsDate()
  scheduledAt: Date;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;

  /** To the questions of the field, in their order. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(2000, { each: true })
  answers?: string[];
}

export class ListAppointmentsQueryDto extends DateRangeQueryDto {
  /** One status or a comma-separated list. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  domain?: string;
}

export class CancelAppointmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;

  @IsOptional()
  @IsBoolean()
  requestRefund?: boolean;
}

export class RescheduleAppointmentDto {
  @Type(() => Date)
  @IsDate()
  newScheduledAt: Date;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class CancelByConsultantDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;
}

export class ConsultantNotesDto {
  @IsString()
  @MaxLength(5000)
  notes: string;
}
