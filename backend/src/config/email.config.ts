import { registerAs } from '@nestjs/config';

export default registerAs('email', () => ({
  sendgridApiKey: process.env.SENDGRID_API_KEY || '',
  fromEmail: process.env.EMAIL_FROM || 'noreply@platform.example.com',
  fromName: process.env.EMAIL_FROM_NAME || 'Platform',
  /** Where messages from the contact form go. */
  supportEmail: process.env.SUPPORT_EMAIL || '',
}));