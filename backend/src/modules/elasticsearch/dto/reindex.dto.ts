import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';

export class ReindexDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  forceReindex?: boolean;
}
