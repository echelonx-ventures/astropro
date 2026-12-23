import { IsString, Length, Matches } from 'class-validator';

export class VerifyTwoFactorDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be a 6-digit code' })
  code: string;
}

/** Where the user already has two-factor on: an app code or a backup code. */
export class SecondFactorDto {
  @IsString()
  @Length(6, 20)
  code: string;
}
