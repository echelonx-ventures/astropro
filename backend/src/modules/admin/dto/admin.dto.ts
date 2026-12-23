import {
  KycDocumentType,
  KycStatus,
  PaymentGateway,
  PaymentStatus,
  PaymentType,
  PayoutStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PageQueryDto, SearchQueryDto } from '../../../common/dto/page-query.dto';
import { RequestPayoutDto } from '../../consultants/dto/consultant-profile.dto';

const SORT_ORDER = ['asc', 'desc'] as const;

/** Money in different currencies is never added up: one report covers one currency. */
export class ReportQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days = 30;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  currency = 'USD';
}

export class TopConsultantsQueryDto extends ReportQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 10;
}

export class MonthlyQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  months = 12;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/)
  currency = 'USD';
}

export class ListAuditLogsQueryDto extends SearchQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  action?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityType?: string;
}

export class ListUsersQueryDto extends SearchQueryDto {
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsIn(['createdAt', 'email', 'firstName', 'lastName', 'lastLoginAt'])
  sortBy = 'createdAt';

  @IsOptional()
  @IsIn(SORT_ORDER)
  sortOrder: (typeof SORT_ORDER)[number] = 'desc';
}

export class UpdateUserStatusDto {
  /** Deleting has its own route, with its own checks. */
  @IsIn([UserStatus.ACTIVE, UserStatus.SUSPENDED])
  status: UserStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ListAdminPaymentsQueryDto extends SearchQueryDto {
  @IsOptional()
  @IsEnum(PaymentStatus)
  status?: PaymentStatus;

  @IsOptional()
  @IsEnum(PaymentGateway)
  gateway?: PaymentGateway;

  @IsOptional()
  @IsEnum(PaymentType)
  type?: PaymentType;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  userId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  consultantId?: string;

  @IsOptional()
  @IsIn(['createdAt', 'paidAt', 'amount'])
  sortBy = 'createdAt';

  @IsOptional()
  @IsIn(SORT_ORDER)
  sortOrder: (typeof SORT_ORDER)[number] = 'desc';
}

export class ListPayoutsQueryDto extends SearchQueryDto {
  @IsOptional()
  @IsEnum(PayoutStatus)
  status?: PayoutStatus;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  consultantId?: string;

  @IsOptional()
  @IsIn(['createdAt', 'amount', 'processedAt'])
  sortBy = 'createdAt';

  @IsOptional()
  @IsIn(SORT_ORDER)
  sortOrder: (typeof SORT_ORDER)[number] = 'desc';
}

export class ReasonDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class InitiatePayoutDto extends RequestPayoutDto {
  @IsString()
  @MaxLength(64)
  consultantId: string;
}

export class ListKycQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsEnum(KycStatus)
  status?: KycStatus;

  @IsOptional()
  @IsEnum(KycDocumentType)
  documentType?: KycDocumentType;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  userId?: string;

  @IsOptional()
  @IsIn(['createdAt', 'reviewedAt'])
  sortBy = 'createdAt';

  @IsOptional()
  @IsIn(SORT_ORDER)
  sortOrder: (typeof SORT_ORDER)[number] = 'desc';
}

export class ApproveKycDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNotes?: string;
}

export class RejectKycDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reviewNotes: string;
}

export class UpdateSettingDto {
  @IsDefined()
  value: any;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;
}

export class SettingDto extends UpdateSettingDto {
  @Matches(/^[a-z0-9_.]{1,100}$/)
  key: string;
}
