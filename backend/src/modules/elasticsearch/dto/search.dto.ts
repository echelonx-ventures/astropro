import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsObject, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class SearchConsultantsDto {
  @ApiPropertyOptional({ description: 'Free-text query over name, bio, skills' })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ description: 'A field of this site' })
  @IsOptional()
  @IsString()
  domain?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minPrice?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 5 })
  @IsOptional()
  @Type(() => Number)
  minRating?: number;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 20;

  @ApiPropertyOptional({ description: 'Extra filters applied to the ES query' })
  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;
}