import { IsIn, IsOptional, IsString, IsTimeZone, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { IsCountry } from '../../../common/decorators/is-country.decorator';
import { LANGUAGES } from '../../../common/languages';
import { CURRENCIES } from '../../payments/money';

export class UpdateUserDto {
  @ApiProperty({ required: false })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  firstName?: string;

  @ApiProperty({ required: false })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  lastName?: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({ required: false })
  @IsTimeZone()
  @IsOptional()
  timezone?: string;

  @ApiProperty({ required: false })
  @IsIn(LANGUAGES)
  @IsOptional()
  locale?: string;

  @ApiProperty({ required: false })
  @IsIn(CURRENCIES)
  @IsOptional()
  currency?: string;

  @ApiProperty({ required: false })
  @IsCountry()
  @IsOptional()
  country?: string;
}
