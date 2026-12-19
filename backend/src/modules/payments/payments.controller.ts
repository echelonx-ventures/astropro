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
} from '@nestjs/common';
import { Request } from 'express';
import { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Public } from '../../common/decorators/public.decorator';
import { UserRole, PaymentGateway } from '@prisma/client';
import { PaymentsService } from './payments.service';
import { CreatePaymentIntentDto, ConfirmPaymentDto, RefundPaymentDto, ListPaymentsQueryDto } from './dto/payment.dto';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';

@ApiTags('payments')
@Controller('payments')
@UseGuards(RolesGuard)
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('intent')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a payment intent' })
  createIntent(@Req() req: { user: AuthenticatedUser }, @Body() dto: CreatePaymentIntentDto) {
    return this.paymentsService.createPaymentIntent(req.user.id, dto);
  }

  @Post(':id/confirm')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Confirm a pending payment' })
  confirm(
    @Req() req: { user: AuthenticatedUser },
    @Param('id') id: string,
    @Body() dto: ConfirmPaymentDto,
  ) {
    return this.paymentsService.confirmPayment(req.user.id, id, dto);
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
    @Param('gateway') gateway: PaymentGateway,
    @Headers() headers: Record<string, string>,
    @Body() body: Record<string, unknown>,
    @Req() req: RawBodyRequest<Request>,
  ) {
    // SECURITY: Require rawBody for webhook signature verification.
    // The fallback (JSON.stringify(body)) is a B1-class risk because it
    // reconstructs the body from parsed JSON, which may differ byte-for-byte
    // from what the gateway signed (key order, whitespace). Always reject
    // if rawBody is missing.
    if (!req.rawBody) {
      throw new Error('Webhook missing raw body — signature verification impossible');
    }

    const rawBody = req.rawBody.toString('utf8');
    const signature =
      headers['stripe-signature'] ?? headers['x-razorpay-signature'] ?? undefined;
    const eventType = headers['x-event-type'] ?? (body.type as string) ?? '';
    return this.paymentsService.handleWebhook(gateway, eventType, body, rawBody, signature);
  }
}