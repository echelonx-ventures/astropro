import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { AccessLevel } from '@prisma/client';

export class UploadDocumentDto {
  @ApiPropertyOptional({ description: 'Shown instead of the file name' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional({ description: 'One of the appointments of the sender' })
  @IsOptional()
  @IsUUID()
  appointmentId?: string;
}

export class ShareDocumentDto {
  @ApiProperty({ description: 'Email or user id of the recipient' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  sharedWith: string;

  @ApiPropertyOptional({ enum: AccessLevel, default: AccessLevel.VIEW })
  @IsOptional()
  @IsEnum(AccessLevel)
  accessLevel?: AccessLevel;

  @ApiPropertyOptional({ description: 'ISO date; share expires after this time' })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class ListDocumentsQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}