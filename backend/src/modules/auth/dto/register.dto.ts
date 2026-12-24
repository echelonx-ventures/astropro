import { IsEmail, IsString, MinLength, IsBoolean, IsIn, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { IsCountry } from '../../../common/decorators/is-country.decorator';
import { LANGUAGES } from '../../../common/languages';
import { CURRENCIES } from '../../payments/money';
import { IsStrongPassword } from './password.decorator';

export class RegisterDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ minLength: 8 })
  @IsStrongPassword()
  password: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  firstName: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  lastName: string;

  @ApiProperty({ required: false })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiProperty({ default: 'UTC' })
  @IsString()
  @IsOptional()
  timezone?: string;

  @ApiProperty({ required: false, description: 'Left out: the default language of the site' })
  @IsIn(LANGUAGES)
  @IsOptional()
  locale?: string;

  @ApiProperty({ required: false, description: 'Left out: that of the country, or the first one of the site' })
  @IsIn(CURRENCIES)
  @IsOptional()
  currency?: string;

  @ApiProperty({ required: false, example: 'IN' })
  @IsCountry()
  @IsOptional()
  country?: string;

  @ApiProperty()
  @IsBoolean()
  consentTerms: boolean;

  @ApiProperty()
  @IsBoolean()
  consentPrivacy: boolean;
}
