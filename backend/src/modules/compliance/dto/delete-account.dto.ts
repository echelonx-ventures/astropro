import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class DeleteAccountDto {
  @ApiPropertyOptional({ description: 'Needed when the account has a password' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  password?: string;

  @ApiPropertyOptional({ description: 'Authenticator or backup code, needed when two-factor is on' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  code?: string;
}
