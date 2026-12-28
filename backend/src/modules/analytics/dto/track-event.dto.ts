import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, Matches, MaxLength, registerDecorator, ValidateNested } from 'class-validator';

const MOST_CHARACTERS = 4_000;

const IsSmallObject = () => (target: object, propertyName: string) =>
  registerDecorator({
    name: 'isSmallObject',
    target: target.constructor,
    propertyName,
    validator: {
      validate: (value: unknown) =>
        typeof value === 'object' && value !== null && !Array.isArray(value) && JSON.stringify(value).length <= MOST_CHARACTERS,
      defaultMessage: () => `${propertyName} has to be an object of at most ${MOST_CHARACTERS} characters`,
    },
  });

class EventContextDto {
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(500) page?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(500) referrer?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(300) userAgent?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(35) locale?: string;
  @ApiProperty({ required: false }) @IsOptional() @IsString() @MaxLength(60) timezone?: string;
}

/**
 * Anybody can send these without an account. So there is no user and no time in
 * it: a visitor could name somebody else, or fill the reports of another year.
 */
export class TrackEventDto {
  @ApiProperty({ example: 'page_view' })
  @Matches(/^[\w.: -]{1,100}$/)
  event!: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  sessionId?: string;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsSmallObject()
  properties?: Record<string, unknown>;

  @ApiProperty({ required: false })
  @IsOptional()
  @ValidateNested()
  @Type(() => EventContextDto)
  context?: EventContextDto;
}

export class TrackEventsDto {
  @ApiProperty({ type: [TrackEventDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => TrackEventDto)
  events!: TrackEventDto[];
}
