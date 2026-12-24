import { PermissionLevel, TenantRole, TenantStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const Lower = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value));

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/;
const SLUG_MESSAGE = 'The sub-domain may have small letters, digits and hyphens, and not start or end with a hyphen';

export class CreateTenantDto {
  /** Without one it is at the top; only the Super Admin can do that. */
  @IsOptional() @IsUUID() parentId?: string;
  @Trim() @IsString() @Length(2, 100) name: string;
  @Lower() @IsString() @Matches(SLUG, { message: SLUG_MESSAGE }) slug: string;
  /** The name of a preset (starter-data.ts); without one it follows the platform. */
  @IsOptional() @IsString() @MaxLength(50) preset?: string;
}

export class CompanyDto {
  @IsOptional() @Trim() @IsString() @MaxLength(200) legalName?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(50) taxNumber?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) address?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) law?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(200) complaintsOfficer?: string;
  @IsOptional() @Trim() @Matches(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/, { message: 'The contact email is not valid' }) @MaxLength(255) contactEmail?: string;
}

export class UpdateTenantDto {
  @IsOptional() @Trim() @IsString() @Length(2, 100) name?: string;
  @IsOptional() @ValidateNested() @Type(() => CompanyDto) company?: CompanyDto;
  @IsOptional() @IsArray() @ArrayMaxSize(300) @IsString({ each: true }) countries?: string[];
  /** Brand, legal texts and rules: key and new value; null goes back to what counts without it. */
  @IsOptional() @IsObject() settings?: Record<string, unknown>;
  /** By language and original text; null goes back to the text that comes with the website. */
  @IsOptional() @IsObject() texts?: Record<string, Record<string, string | null>>;
}

export class SetStatusDto {
  @IsEnum(TenantStatus) status: TenantStatus;
}

export class MoveTenantDto {
  /** null moves it to the top. */
  @IsOptional() @IsUUID() parentId?: string | null;
}

export class SetPermissionDto {
  @IsEnum(PermissionLevel) level: PermissionLevel;
  @IsOptional() @IsObject() limits?: Record<string, unknown>;
  @IsOptional() @IsBoolean() canDelegate?: boolean;
  @IsOptional() @IsBoolean() isLocked?: boolean;
}

export class SetMemberPermissionDto {
  @IsEnum(PermissionLevel) level: PermissionLevel;
}

export class InviteDto {
  @Lower() @IsEmail() @MaxLength(255) email: string;
  @IsEnum(TenantRole) role: TenantRole;
}

export class SetSlugDto {
  @Lower() @IsString() @Matches(SLUG, { message: SLUG_MESSAGE }) slug: string;
}

export class AddDomainDto {
  @Lower()
  @IsString()
  @MaxLength(253)
  @Matches(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/, { message: 'Enter a domain such as example.com' })
  host: string;
}

export class VisitDto {
  @Trim() @IsString() @Length(5, 300) reason: string;
}

export class DecideDto {
  @IsBoolean() approve: boolean;
}

export class SetMainAddressDto {
  /** Left out or null: the sub-domain. */
  @IsOptional() @IsUUID() domainId?: string | null;
}

export class ChangeServicesDto {
  /** Key and new value; null removes what was saved. */
  @IsObject() changes: Record<string, unknown>;
}

export class PreviewMessageDto {
  @IsString() @MaxLength(10) language: string;
  /** Key and text, as they would be saved. */
  @IsOptional() @IsObject() texts?: Record<string, string>;
}
