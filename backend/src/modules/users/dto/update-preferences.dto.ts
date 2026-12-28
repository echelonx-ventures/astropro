import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, Max, Min, registerDecorator } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Such as { "new_message": false }: switches by name, and nothing nested that Prisma could take for a command. */
const IsSwitches = () => (target: object, propertyName: string) =>
  registerDecorator({
    name: 'isSwitches',
    target: target.constructor,
    propertyName,
    validator: {
      validate: (value: unknown) =>
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        Object.keys(value).length <= 50 &&
        Object.entries(value).every(([name, isOn]) => name.length <= 60 && typeof isOn === 'boolean'),
      defaultMessage: () => `${propertyName} has to say true or false for each kind of message`,
    },
  });

export class UpdatePreferencesDto {
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'boolean' } })
  @IsOptional()
  @IsSwitches()
  emailNotifications?: Record<string, boolean>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'boolean' } })
  @IsOptional()
  @IsSwitches()
  smsNotifications?: Record<string, boolean>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'boolean' } })
  @IsOptional()
  @IsSwitches()
  pushNotifications?: Record<string, boolean>;

  @ApiProperty({ required: false, type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsInt({ each: true })
  @Min(5, { each: true })
  @Max(10_080, { each: true })
  appointmentReminderMinutes?: number[];

  @ApiProperty({ required: false, enum: ['light', 'dark', 'system'] })
  @IsOptional()
  @IsIn(['light', 'dark', 'system'])
  theme?: string;
}
