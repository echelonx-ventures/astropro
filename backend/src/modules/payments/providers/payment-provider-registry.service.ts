import { BadRequestException, Injectable } from '@nestjs/common';
import { PaymentGateway } from '@prisma/client';
import { PayPalProvider } from './paypal.provider';
import { PaymentProvider } from './payment-provider';
import { RazorpayProvider } from './razorpay.provider';
import { StripeProvider } from './stripe.provider';

/** The payment gateways whose keys are set on this server. */
@Injectable()
export class PaymentProviderRegistryService {
  private readonly providers: PaymentProvider[];

  constructor(stripe: StripeProvider, razorpay: RazorpayProvider, paypal: PayPalProvider) {
    this.providers = [stripe, razorpay, paypal];
  }

  /** With a currency, only those that take it. */
  getEnabledGateways(currency?: string): PaymentGateway[] {
    return this.providers.filter((provider) => provider.isConfigured() && (!currency || (provider.supports?.(currency) ?? true))).map((provider) => provider.gateway);
  }

  get(gateway: PaymentGateway): PaymentProvider {
    const provider = this.providers.find((candidate) => candidate.gateway === gateway);
    if (!provider?.isConfigured()) {
      throw new BadRequestException(`${gateway} payments are not available`);
    }
    return provider;
  }
}
