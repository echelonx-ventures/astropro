import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LogoutDto {
  /** Browsers leave it out: theirs is in a cookie. */
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  refreshToken?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  allDevices?: boolean;
}
