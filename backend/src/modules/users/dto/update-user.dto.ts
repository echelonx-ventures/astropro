import { IsIn, IsOptional, IsString, IsTimeZone, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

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
  @IsString()
  @MaxLength(10)
  @IsOptional()
  locale?: string;

  @ApiProperty({ required: false })
  @IsIn(['USD', 'EUR', 'GBP', 'INR'])
  @IsOptional()
  currency?: string;
}
