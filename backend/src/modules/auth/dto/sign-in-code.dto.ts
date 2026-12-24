import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { OmitType } from '@nestjs/swagger';
import { LANGUAGES } from '../../../common/languages';
import { RegisterDto } from './register.dto';

export class RequestCodeDto {
  /** An email address, or a mobile number with its country code. */
  @IsString() @MaxLength(254) to: string;
  /** Of the page on which the code is asked for. */
  @IsOptional() @IsIn(LANGUAGES) language?: string;
}

export class UseCodeDto {
  @IsString() @MaxLength(254) to: string;
  @IsString() @Matches(/^\d{6}$/, { message: 'code must have 6 digits' }) code: string;
}

/** For somebody new, after their code was right. */
export class RegisterWithCodeDto extends OmitType(RegisterDto, ['email', 'password', 'phone'] as const) {
  @IsString() @MaxLength(100) token: string;
  /** Only for those who came with a mobile number: every account has an email address. */
  @IsOptional() @IsEmail() email?: string;
}
