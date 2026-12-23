import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface Check {
  /** All of them have to be set. */
  needs: string[];
  url: string;
  headers: Record<string, string>;
  body?: URLSearchParams;
}

const TIMEOUT_MS = 10_000;

/** Asks a service for something harmless, to see whether it accepts the saved keys. */
@Injectable()
export class ServiceCheck {
  constructor(private config: ConfigService) {}

  async run(service: string): Promise<{ ok: boolean; message: string }> {
    const check = this.checks()[service];
    if (!check) throw new BadRequestException('This cannot be tested');
    if (check.needs.some((path) => !this.config.get(path))) return { ok: false, message: 'The keys are not complete yet.' };

    let response: Response;
    try {
      response = await fetch(check.url, {
        method: check.body ? 'POST' : 'GET',
        headers: check.headers,
        body: check.body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return { ok: false, message: 'The service did not answer. Please try again in a moment.' };
    }
    await response.body?.cancel();
    if (response.ok) return { ok: true, message: 'It works: the service accepted the keys.' };
    if (response.status === 401) return { ok: false, message: 'The service does not accept these keys.' };
    if (response.status === 403) return { ok: false, message: 'The service knows the key, but the key lacks a permission.' };
    return { ok: false, message: `The service answered with error ${response.status}.` };
  }

  private checks(): Record<string, Check> {
    const get = (path: string) => this.config.get<string>(path) ?? '';
    const bearer = (path: string) => ({ Authorization: `Bearer ${get(path)}` });
    const basic = (user: string, password: string) => ({
      Authorization: `Basic ${Buffer.from(`${get(user)}:${get(password)}`).toString('base64')}`,
    });
    const paypalHost = get('payment.paypalMode') === 'live' ? 'api-m.paypal.com' : 'api-m.sandbox.paypal.com';
    // The one that the chat uses.
    const openRouter = Boolean(get('ai.openrouterApiKey'));

    return {
      stripe: {
        needs: ['payment.stripeSecretKey', 'payment.stripeWebhookSecret'],
        url: 'https://api.stripe.com/v1/balance',
        headers: bearer('payment.stripeSecretKey'),
      },
      razorpay: {
        needs: ['payment.razorpayKeyId', 'payment.razorpayKeySecret', 'payment.razorpayWebhookSecret'],
        url: 'https://api.razorpay.com/v1/payments?count=1',
        headers: basic('payment.razorpayKeyId', 'payment.razorpayKeySecret'),
      },
      paypal: {
        needs: ['payment.paypalClientId', 'payment.paypalClientSecret', 'payment.paypalWebhookId'],
        url: `https://${paypalHost}/v1/oauth2/token`,
        headers: basic('payment.paypalClientId', 'payment.paypalClientSecret'),
        body: new URLSearchParams({ grant_type: 'client_credentials' }),
      },
      email: {
        needs: ['email.sendgridApiKey', 'email.fromEmail'],
        url: 'https://api.sendgrid.com/v3/scopes',
        headers: bearer('email.sendgridApiKey'),
      },
      sms: {
        needs: ['sms.twilioAccountSid', 'sms.twilioAuthToken', 'sms.twilioPhoneNumber'],
        url: `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(get('sms.twilioAccountSid'))}.json`,
        headers: basic('sms.twilioAccountSid', 'sms.twilioAuthToken'),
      },
      video: {
        needs: ['meeting.dailyApiKey'],
        url: 'https://api.daily.co/v1/',
        headers: bearer('meeting.dailyApiKey'),
      },
      ai: openRouter
        ? {
            needs: ['ai.openrouterApiKey'],
            url: 'https://openrouter.ai/api/v1/key',
            headers: bearer('ai.openrouterApiKey'),
          }
        : { needs: ['ai.openaiApiKey'], url: 'https://api.openai.com/v1/models', headers: bearer('ai.openaiApiKey') },
    };
  }
}
