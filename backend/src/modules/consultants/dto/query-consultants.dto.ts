import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Transform, Type } from 'class-transformer';

/**
 * Query parameters for GET /consultants. Validation lives here (not in the
 * controller) so malformed input is rejected with 400 before reaching Prisma,
 * which would otherwise throw on negative page or a non-SortOrder value.
 */
export class QueryConsultantsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Filter by domain', enum: ['LEGAL', 'ASTROLOGY', 'MEDICAL', 'EDUCATION'] })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  domain?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  minRating?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  maxPrice?: number;

  @ApiPropertyOptional({ description: 'Filter by specialty name (substring)' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  specialty?: string;

  @ApiPropertyOptional({ description: 'true = available now, false = not available' })
  @IsOptional()
  // Read from the raw query: implicit conversion turns the string 'false' into true.
  @Transform(({ obj }) => (obj.available === 'true' ? true : obj.available === 'false' ? false : obj.available))
  @IsBoolean()
  available?: boolean;

  @ApiPropertyOptional({ description: 'Free-text search over name, tagline, bio' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  search?: string;

  @ApiPropertyOptional({ default: 'ratingAvg', enum: ['ratingAvg', 'price', 'experience'] })
  @IsOptional()
  @IsString()
  @IsEnum(['ratingAvg', 'price', 'experience'])
  sortBy?: string = 'ratingAvg';

  @ApiPropertyOptional({ default: 'desc', enum: ['asc', 'desc'] })
  @IsOptional()
  @IsString()
  @IsEnum(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc' = 'desc';
}