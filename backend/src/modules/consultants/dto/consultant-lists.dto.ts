import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PageQueryDto, SearchQueryDto } from '../../../common/dto/page-query.dto';

export class ConsultantAppointmentsQueryDto extends SearchQueryDto {
  /** One status or a comma-separated list. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  status?: string;
}

export class ConsultantReviewsQueryDto extends PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;
}
