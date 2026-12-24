import { IsOptional, IsString, MaxLength } from 'class-validator';

/** The versions that were shown. */
export class AcceptConsentsDto {
  @IsOptional() @IsString() @MaxLength(40) terms?: string;
  @IsOptional() @IsString() @MaxLength(40) privacy?: string;
}
