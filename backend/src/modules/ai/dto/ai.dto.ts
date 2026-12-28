import { IsNumber, IsOptional, IsString, MaxLength, Min, Max } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateSessionDto {
  @ApiProperty({ description: 'A field of this site' })
  @IsString()
  @MaxLength(40)
  domain: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;
}

export class SendMessageDto {
  @ApiProperty()
  @IsString()
  content: string;
}

export class GenerateResponseDto {
  @ApiProperty({ description: 'User message sent to the model' })
  @IsString()
  content: string;

  @ApiProperty({ description: 'A field of this site' })
  @IsString()
  @MaxLength(40)
  domain: string;

  @ApiPropertyOptional({ description: 'Use an existing session instead of creating one' })
  @IsOptional()
  @IsString()
  sessionId?: string;
}

export class ListSessionsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100_000)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}