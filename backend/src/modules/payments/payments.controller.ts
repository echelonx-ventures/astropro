import { NeedsConsent } from '../../common/guards/consent.guard';
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
  Req,
  HttpCode,
  HttpStatus,
  Headers,
  RawBodyRequest,
  BadRequestException,
} from '@nestjs/common';
import { IncomingHttpHeaders } from 'http';
import { Request } from 'express';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Public } from '../../common/decorators/public.decorator';
import { UserRole } from '@prisma/client';
import { PaymentsService } from './payments.service';
import { CreateCheckoutDto, GatewaysQueryDto, RefundPaymentDto, ListPaymentsQueryDto } from './dto/payment.dto';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

@ApiTags('payments')
@Controller('payments')
@UseGuards(RolesGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('gateways')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Payment gateways that can be used here, for a currency' })
  gateways(@Query() { currency }: GatewaysQueryDto) {
    return this.paymentsService.getEnabledGateways(currency);
  }

  @Post('checkout')
  @NeedsConsent()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start paying for an appointment' })
  createCheckout(@Req() req: { user: AuthenticatedUser }, @Body() dto: CreateCheckoutDto) {
    return this.paymentsService.createCheckout(req.user.id, dto);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ask the gateway whether a payment went through' })
  confirm(@Req() req: { user: AuthenticatedUser }, @Param('id') id: string) {
    return this.paymentsService.confirmPayment(req.user.id, id);
  }

  @Post(':id/refund')
  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Refund a succeeded payment (admin)' })
  refund(@Param('id') id: string, @Body() dto: RefundPaymentDto) {
    return this.paymentsService.refundPayment(id, dto.reason);
  }

  @Get('my')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List the current user payments' })
  myPayments(@Req() req: { user: AuthenticatedUser }, @Query() query: ListPaymentsQueryDto) {
    return this.paymentsService.getUserPayments(req.user.id, query);
  }

  @Get()
  @ApiBearerAuth()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'List all payments (admin)' })
  allPayments(@Query() query: ListPaymentsQueryDto) {
    return this.paymentsService.getAllPayments(query);
  }

  @Post('webhooks/:gateway')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Payment gateway webhook receiver' })
  webhook(
    @Param('gateway') gateway: string,
    @Headers() headers: IncomingHttpHeaders,
    @Body() body: Record<string, unknown>,
    @Req() req: RawBodyRequest<Request>,
  ) {
    // Signatures cover the exact bytes received, so the parsed body will not do.
    if (!req.rawBody) throw new BadRequestException('Missing request body');
    return this.paymentsService.handleWebhook(gateway, req.rawBody, headers, body);
  }
}
