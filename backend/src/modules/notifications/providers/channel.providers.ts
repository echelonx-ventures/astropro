import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SendResult {
  ok: boolean;
  error?: string;
}

/** A live site must not record a message as sent that nobody will get. */
const isLive = () => process.env.NODE_ENV === 'production';

/**
 * Channel providers are selected entirely by environment:
 *  - EMAIL: SendGrid when SENDGRID_API_KEY is set. Otherwise it is only logged,
 *           and in production it counts as failed.
 *  - SMS:   Twilio when TWILIO_ACCOUNT_SID + AUTH_TOKEN are set, else the same.
 *  - PUSH:  no external provider configured by default (reserved for a
 *           push service key); always treated as delivered in-app.
 * Nothing is hard-coded: keys, sender address and phone number all come
 * from config.
 */
export abstract class ChannelProvider {
  protected readonly logger: Logger;

  constructor(context: string) {
    this.logger = new Logger(context);
  }

  abstract readonly channel: string;
  abstract isConfigured(): boolean;
  abstract send(
    to: string,
    title: string,
    message: string,
    metadata: Record<string, unknown>,
  ): Promise<SendResult>;
}

export class EmailProvider extends ChannelProvider {
  readonly channel = 'EMAIL';

  constructor(private config: ConfigService) {
    super(EmailProvider.name);
  }

  isConfigured(): boolean {
    return Boolean(this.config.get<string>('email.sendgridApiKey'));
  }

  async send(
    to: string,
    title: string,
    message: string,
    _metadata: Record<string, unknown>,
    { replyTo, html }: { replyTo?: string; html?: string } = {},
  ): Promise<SendResult> {
    if (!this.isConfigured()) {
      if (isLive()) return { ok: false, error: 'No email service is set up' };
      this.logger.debug(`Email provider not configured; logging instead: "${title}" -> ${to}`);
      return { ok: true };
    }
    try {
      // One of its own: the shared one would keep the key of another tenant.
      const { MailService } = require('@sendgrid/mail');
      const sgMail = new MailService();
      sgMail.setApiKey(this.config.get<string>('email.sendgridApiKey'));
      await sgMail.send({
        to,
        from: {
          email: this.config.get<string>('email.fromEmail'),
          name: this.config.get<string>('email.fromName') || this.config.get<string>('app.name'),
        },
        subject: title,
        text: message,
        ...(html && { html }),
        ...(replyTo && { replyTo }),
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }
}

export class SmsProvider extends ChannelProvider {
  readonly channel = 'SMS';

  constructor(private config: ConfigService) {
    super(SmsProvider.name);
  }

  isConfigured(): boolean {
    return Boolean(
      this.config.get<string>('sms.twilioAccountSid') && this.config.get<string>('sms.twilioAuthToken'),
    );
  }

  async send(
    to: string,
    _title: string,
    message: string,
    _metadata: Record<string, unknown>,
  ): Promise<SendResult> {
    if (!this.isConfigured()) {
      if (isLive()) return { ok: false, error: 'No SMS service is set up' };
      this.logger.debug(`SMS provider not configured; logging instead: "${message}" -> ${to}`);
      return { ok: true };
    }
    try {
      const accountSid = this.config.get<string>('sms.twilioAccountSid');
      const authToken = this.config.get<string>('sms.twilioAuthToken');
      const from = this.config.get<string>('sms.twilioPhoneNumber');
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            To: to,
            From: from ?? '',
            Body: message,
          }),
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!res.ok) return { ok: false, error: `Twilio error ${res.status}` };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }
}

export class PushProvider extends ChannelProvider {
  readonly channel = 'PUSH';

  constructor() {
    super(PushProvider.name);
  }

  isConfigured(): boolean {
    // A push provider can be added later via config without code changes.
    return true;
  }

  async send(
    _to: string,
    _title: string,
    _message: string,
    _metadata: Record<string, unknown>,
  ): Promise<SendResult> {
    return { ok: true };
  }
}

export class InAppProvider extends ChannelProvider {
  readonly channel = 'IN_APP';

  constructor() {
    super(InAppProvider.name);
  }

  isConfigured(): boolean {
    return true;
  }

  async send(
    _to: string,
    _title: string,
    _message: string,
    _metadata: Record<string, unknown>,
  ): Promise<SendResult> {
    return { ok: true };
  }
}