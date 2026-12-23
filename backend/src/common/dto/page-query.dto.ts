import { Type } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class DateRangeQueryDto extends PageQueryDto {
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;
}

export class SearchQueryDto extends DateRangeQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export const skipTake = ({ page, limit }: PageQueryDto) => ({ skip: (page - 1) * limit, take: limit });

/** The list shape used by the whole API. */
export function toPage<T>(items: T[], total: number, { page, limit }: { page: number; limit: number }) {
  return { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

/** A plain date as the end of the range includes that whole day. */
export function dateRange({ fromDate, toDate }: { fromDate?: string; toDate?: string }) {
  if (!fromDate && !toDate) return undefined;
  return {
    ...(fromDate && { gte: new Date(fromDate) }),
    ...(toDate && { lte: new Date(toDate.length === 10 ? `${toDate}T23:59:59.999Z` : toDate) }),
  };
}
