import { ConfigService } from '@nestjs/config';
import { ServiceCheck } from './service-check';

describe('ServiceCheck', () => {
  const stripe = { payment: { stripeSecretKey: 'sk_1', stripeWebhookSecret: 'whsec_1' } };
  const request = jest.spyOn(global, 'fetch');
  afterAll(() => request.mockRestore());

  it.each([
    [200, true, 'It works'],
    [401, false, 'does not accept'],
    [403, false, 'permission'],
    [500, false, 'error 500'],
  ])('explains answer %s', async (status, ok, message) => {
    request.mockResolvedValue(new Response('{}', { status }));
    const result = await new ServiceCheck(new ConfigService(stripe)).run('stripe');
    expect(result).toEqual({ ok, message: expect.stringContaining(message) });
    expect(request).toHaveBeenLastCalledWith(
      'https://api.stripe.com/v1/balance',
      expect.objectContaining({ headers: { Authorization: 'Bearer sk_1' } }),
    );
  });

  it('asks nothing while a key is missing', async () => {
    request.mockClear();
    const result = await new ServiceCheck(new ConfigService({ payment: { stripeSecretKey: 'sk_1' } })).run('stripe');
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining('not complete') });
    expect(request).not.toHaveBeenCalled();
  });

  it('survives a service that does not answer', async () => {
    request.mockRejectedValue(new Error('timeout'));
    await expect(new ServiceCheck(new ConfigService(stripe)).run('stripe')).resolves.toMatchObject({ ok: false });
  });
});
