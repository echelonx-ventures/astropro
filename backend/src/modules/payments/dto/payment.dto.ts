import { CURRENCIES } from '../money';
import { IsIn, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { PaymentGateway } from '@prisma/client';

/** The price is not part of the request: the server takes it from the appointment. */
export class CreateCheckoutDto {
  @ApiProperty()
  @IsString()
  @MaxLength(64)
  appointmentId: string;

  @ApiProperty({ enum: PaymentGateway })
  @IsEnum(PaymentGateway)
  gateway: PaymentGateway;
}

export class RefundPaymentDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

export class ListPaymentsQueryDto {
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

export class GatewaysQueryDto {
  @ApiPropertyOptional({ description: 'Only gateways that take this currency' })
  @IsOptional()
  @IsIn(CURRENCIES)
  currency?: string;
}
