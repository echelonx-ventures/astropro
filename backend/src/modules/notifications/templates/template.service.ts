import { siteUrl } from '../../../database/site-url';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Handlebars from 'handlebars';
import * as fs from 'fs';
import * as path from 'path';

export interface TemplateData {
  platformName?: string;
  frontendUrl?: string;
  currentYear?: number;
  firstName?: string;
  email?: string;
  // Welcome
  // Password reset
  resetUrl?: string;
  verifyUrl?: string;
  expiryHours?: number;
  // Appointment
  consultantName?: string;
  consultantSpecialty?: string;
  appointmentDate?: string;
  appointmentTime?: string;
  timezone?: string;
  duration?: number;
  appointmentType?: string;
  meetingUrl?: string;
  appointmentId?: string;
  timeUntilAppointment?: string;
  // Booking confirmation
  paymentRequired?: boolean;
  amount?: string;
  currency?: string;
  // Payment receipt
  transactionId?: string;
  paymentDate?: string;
  status?: string;
  paymentMethod?: string;
  paymentId?: string;
}

@Injectable()
export class TemplateService {
  private templates: Map<string, HandlebarsTemplateDelegate> = new Map();
  /** nest-cli.json copies the .hbs files next to the compiled code. */
  private templatesPath: string;

  constructor(private config: ConfigService) {
    this.templatesPath = __dirname;
    this.loadTemplates();
  }

  private loadTemplates() {
    const templateFiles = [
      'welcome.hbs',
      'password-reset.hbs',
      'verify-email.hbs',
      'appointment-reminder.hbs',
      'booking-confirmation.hbs',
      'payment-receipt.hbs',
      'appointment-reminder-sms.hbs',
      'booking-confirmation-sms.hbs',
      'payment-receipt-sms.hbs',
    ];

    for (const file of templateFiles) {
      const filePath = path.join(this.templatesPath, file);
      // Fails at startup when a file is missing: otherwise emails would silently not be sent.
      const source = fs.readFileSync(filePath, 'utf-8');
      this.templates.set(file.replace('.hbs', ''), Handlebars.compile(source));
    }
  }

  getDefaultData(): Partial<TemplateData> {
    return {
      platformName: this.config.get<string>('app.name') || 'Consultancy Platform',
      frontendUrl: siteUrl(this.config),
      currentYear: new Date().getFullYear(),
    };
  }

  render(templateName: string, data: TemplateData): string {
    const template = this.templates.get(templateName);
    if (!template) {
      throw new Error(`Template "${templateName}" not found`);
    }

    const mergedData = { ...this.getDefaultData(), ...data };
    return template(mergedData);
  }

  renderWelcome(data: TemplateData): string {
    return this.render('welcome', data);
  }

  renderPasswordReset(data: TemplateData): string {
    return this.render('password-reset', data);
  }

  renderVerifyEmail(data: TemplateData): string {
    return this.render('verify-email', data);
  }

  renderAppointmentReminder(data: TemplateData): string {
    return this.render('appointment-reminder', data);
  }

  renderBookingConfirmation(data: TemplateData): string {
    return this.render('booking-confirmation', data);
  }

  renderPaymentReceipt(data: TemplateData): string {
    return this.render('payment-receipt', data);
  }

  // SMS templates
  renderAppointmentReminderSms(data: TemplateData): string {
    return this.render('appointment-reminder-sms', data);
  }

  renderBookingConfirmationSms(data: TemplateData): string {
    return this.render('booking-confirmation-sms', data);
  }

  renderPaymentReceiptSms(data: TemplateData): string {
    return this.render('payment-receipt-sms', data);
  }

  /** Get list of available templates */
  getAvailableTemplates(): string[] {
    return Array.from(this.templates.keys());
  }
}