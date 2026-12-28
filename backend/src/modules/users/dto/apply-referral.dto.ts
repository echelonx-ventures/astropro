import { IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ApplyReferralDto {
  @ApiProperty()
  @IsString()
  @Length(1, 60)
  code!: string;
}
