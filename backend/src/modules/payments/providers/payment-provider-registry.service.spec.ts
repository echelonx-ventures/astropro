import { createHmac } from 'crypto';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import Stripe from 'stripe';
import { PaymentProviderRegistryService } from './payment-provider-registry.service';
import { PayPalProvider } from './paypal.provider';
import { RazorpayProvider } from './razorpay.provider';
import { StripeProvider } from './stripe.provider';

const KEYS = {
  'payment.stripeSecretKey': 'sk_test_x',
  'payment.stripeWebhookSecret': 'whsec_x',
  'payment.razorpayKeyId': 'rzp_test_x',
  'payment.razorpayKeySecret': 'secret',
  'payment.razorpayWebhookSecret': 'rzp_hook',
  'payment.paypalClientId': 'client',
  'payment.paypalClientSecret': 'secret',
  'payment.paypalWebhookId': 'WH-1',
};
const config = (overrides: Record<string, string> = {}): any => {
  const values: Record<string, string> = { ...KEYS, ...overrides };
  return { get: (key: string) => values[key] };
};
const payment: any = {
  id: 'pay-1',
  paymentReference: 'pay_ref',
  gatewayPaymentId: 'order_1',
  amount: new Prisma.Decimal('499.50'),
  currency: 'INR',
};

describe('PaymentProviderRegistryService', () => {
  const registry = (overrides?: Record<string, string>) => {
    const settings = config(overrides);
    return new PaymentProviderRegistryService(
      new StripeProvider(settings),
      new RazorpayProvider(settings),
      new PayPalProvider(settings),
    );
  };

  it('offers only gateways that have all their keys', () => {
    expect(registry().getEnabledGateways()).toEqual(['STRIPE', 'RAZORPAY', 'PAYPAL']);
    expect(registry({ 'payment.razorpayKeySecret': '' }).getEnabledGateways()).toEqual(['STRIPE', 'PAYPAL']);
  });

  it('refuses a gateway that is not configured', () => {
    expect(() => registry({ 'payment.paypalClientId': '' }).get('PAYPAL')).toThrow(BadRequestException);
  });
});

describe('StripeProvider', () => {
  const body = Buffer.from(
    JSON.stringify({
      id: 'evt_1',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_1', object: 'checkout.session', metadata: { paymentId: 'pay-1' } } },
    }),
  );
  const sign = (secret: string) =>
    Stripe.webhooks.generateTestHeaderString({ payload: body.toString(), secret });

  it('reads a correctly signed webhook', async () => {
    const event = await new StripeProvider(config()).readWebhook(body, { 'stripe-signature': sign('whsec_x') });
    expect(event).toEqual({ id: 'evt_1', type: 'checkout.session.completed', externalId: 'cs_1', paymentId: 'pay-1' });
  });

  it('refuses a wrong or missing signature, and everything when no secret is set', async () => {
    const provider = new StripeProvider(config());
    expect(await provider.readWebhook(body, { 'stripe-signature': sign('whsec_other') })).toBeNull();
    expect(await provider.readWebhook(body, {})).toBeNull();
    const withoutSecret = new StripeProvider(config({ 'payment.stripeWebhookSecret': '' }));
    expect(await withoutSecret.readWebhook(body, { 'stripe-signature': sign('whsec_x') })).toBeNull();
  });

  it('counts an already refunded charge as refunded and passes on other failures', async () => {
    const provider = new StripeProvider(config());
    const create = jest.fn();
    (provider as any).cached = { key: config().get('payment.stripeSecretKey'), client: { refunds: { create } } };
    create.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'charge_already_refunded' }));
    await expect(provider.refund(payment, 'pi_1')).resolves.toBeUndefined();
    create.mockRejectedValueOnce(new Error('insufficient balance'));
    await expect(provider.refund(payment, 'pi_1')).rejects.toThrow('insufficient balance');
    create.mockResolvedValueOnce({ id: 're_1', status: 'failed' });
    await expect(provider.refund(payment, 'pi_1')).rejects.toThrow('failed');
  });
});

describe('RazorpayProvider', () => {
  const withClient = (client: any) => {
    const provider = new RazorpayProvider(config());
    (provider as any).client = () => client;
    return provider;
  };
  const charge = (status: string) => ({ id: 'pay_rzp', status, amount: 49950, currency: 'INR' });

  it('refuses a wrong signature and reads order and event ids from a good one', async () => {
    const body = Buffer.from(
      JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_rzp', order_id: 'order_1' } } } }),
    );
    const provider = new RazorpayProvider(config());
    const signature = createHmac('sha256', 'rzp_hook').update(body).digest('hex');
    expect(await provider.readWebhook(body, { 'x-razorpay-signature': '0'.repeat(64) })).toBeNull();
    expect(await provider.readWebhook(body, {})).toBeNull();
    expect(
      await provider.readWebhook(body, { 'x-razorpay-signature': signature, 'x-razorpay-event-id': 'evt_9' }),
    ).toEqual({ id: 'evt_9', type: 'payment.captured', externalId: 'order_1' });
  });

  it('is open until a payment is captured', async () => {
    const fetchPayments = jest.fn().mockResolvedValue({ items: [charge('failed')] });
    const state = await withClient({ orders: { fetchPayments } }).getState(payment);
    expect(state).toEqual({
      status: 'open',
      action: { razorpay: { keyId: 'rzp_test_x', orderId: 'order_1', amount: 49950, currency: 'INR' } },
    });
  });

  it('takes money that was only authorized', async () => {
    const capture = jest.fn().mockResolvedValue(charge('captured'));
    const provider = withClient({
      orders: { fetchPayments: jest.fn().mockResolvedValue({ items: [charge('authorized')] }) },
      payments: { capture },
    });
    expect(await provider.getState(payment)).toMatchObject({ status: 'paid', chargeId: 'pay_rzp' });
    expect(capture).toHaveBeenCalledWith('pay_rzp', 49950, 'INR');
  });

  it('turns the plain objects the SDK rejects with into readable errors', async () => {
    const reject = jest.fn().mockRejectedValue({ statusCode: 400, error: { description: 'Low balance' } });
    const provider = withClient({ payments: { refund: reject, fetch: jest.fn().mockResolvedValue(charge('captured')) } });
    await expect(provider.refund(payment, 'pay_rzp')).rejects.toThrow('Low balance');
  });
});

describe('PayPalProvider', () => {
  const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
  const token = reply(200, { access_token: 't', expires_in: 3600 });
  const completed = {
    id: 'order_1',
    status: 'COMPLETED',
    purchase_units: [
      { payments: { captures: [{ id: 'cap_1', status: 'COMPLETED', amount: { value: '499.50', currency_code: 'INR' } }] } },
    ],
  };
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce(token as any);
  });
  afterEach(() => fetchMock.mockRestore());

  it('takes the money once the customer has approved', async () => {
    fetchMock
      .mockResolvedValueOnce(reply(200, { id: 'order_1', status: 'APPROVED' }) as any)
      .mockResolvedValueOnce(reply(201, completed) as any);
    expect(await new PayPalProvider(config()).getState(payment)).toMatchObject({ status: 'paid', chargeId: 'cap_1' });
    expect(fetchMock.mock.calls[2][0]).toContain('/v2/checkout/orders/order_1/capture');
  });

  it('believes a webhook only if PayPal vouches for the exact bytes', async () => {
    const raw = '{ "id":"WH-EVT", "event_type":"PAYMENT.CAPTURE.COMPLETED", "resource":{"custom_id":"pay-1"} }';
    fetchMock
      .mockResolvedValueOnce(reply(200, { verification_status: 'SUCCESS' }) as any)
      .mockResolvedValueOnce(reply(200, { verification_status: 'FAILURE' }) as any);
    const provider = new PayPalProvider(config());
    const headers = { 'paypal-transmission-sig': 's' };
    expect(await provider.readWebhook(Buffer.from(raw), headers)).toMatchObject({ id: 'WH-EVT', paymentId: 'pay-1' });
    expect(fetchMock.mock.calls[1][1].body).toContain(`"webhook_event":${raw}}`);
    expect(await provider.readWebhook(Buffer.from(raw), headers)).toBeNull();
    expect(await provider.readWebhook(Buffer.from(raw), {})).toBeNull();
  });
});

it('offers PayPal only for a currency that it takes', () => {
  const values = config();
  const registry = new PaymentProviderRegistryService(new StripeProvider(values), new RazorpayProvider(values), new PayPalProvider(values));
  expect(registry.getEnabledGateways('EUR')).toContain('PAYPAL');
  expect(registry.getEnabledGateways('INR')).toEqual(registry.getEnabledGateways().filter((gateway) => gateway !== 'PAYPAL'));
});
