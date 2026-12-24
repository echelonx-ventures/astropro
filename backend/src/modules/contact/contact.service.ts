import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailProvider } from '../notifications/providers/channel.providers';
import { ContactDto } from './contact.dto';

@Injectable()
export class ContactService {
  private readonly logger = new Logger(ContactService.name);
  private readonly mailer: EmailProvider;

  constructor(private config: ConfigService) {
    this.mailer = new EmailProvider(config);
  }

  /** Emails the message to support. Fails loudly: nobody may think a lost message was sent. */
  async send({ email, message }: ContactDto) {
    const support = this.config.get<string>('email.supportEmail');
    if (!support || !this.mailer.isConfigured()) {
      this.logger.error('A contact message was refused: SUPPORT_EMAIL or SENDGRID_API_KEY is not set');
      throw this.notSent();
    }

    const text = `From: ${email} (typed into the contact form, not verified)\n\n${message}`;
    const result = await this.mailer.send(support, 'Message from the contact form', text, {}, { replyTo: email });
    if (!result.ok) {
      this.logger.error(`A contact message could not be sent: ${result.error}`);
      throw this.notSent();
    }
    return { sent: true };
  }

  private notSent() {
    return new ServiceUnavailableException('Your message could not be sent. Please try again later.');
  }
}
