import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

export const DEFAULT_SETTINGS: Array<{ key: string; value: Prisma.InputJsonValue; description: string; isPublic: boolean }> = [
  // Feature flags
  { key: 'feature.enable_appointments', value: true, description: 'Enable appointment booking', isPublic: true },
  { key: 'feature.enable_consultants', value: true, description: 'Enable consultant marketplace', isPublic: true },
  { key: 'feature.enable_payments', value: true, description: 'Enable payment processing', isPublic: true },
  { key: 'feature.enable_ai_chat', value: true, description: 'Enable AI chat assistant', isPublic: true },
  { key: 'feature.enable_documents', value: true, description: 'Enable document upload/sharing', isPublic: true },
  { key: 'feature.enable_referrals', value: true, description: 'Enable referral program', isPublic: true },
  { key: 'feature.enable_reviews', value: true, description: 'Enable consultant reviews', isPublic: true },
  { key: 'feature.enable_messaging', value: true, description: 'Enable user↔consultant messaging', isPublic: true },
  { key: 'messaging.max_message_length', value: 2000, description: 'Maximum message length in characters', isPublic: true },
  { key: 'feature.maintenance_mode', value: false, description: 'Platform maintenance mode', isPublic: true },

  // Payment gateway configs
  { key: 'payment.stripe.enabled', value: false, description: 'Enable Stripe payments', isPublic: false },
  { key: 'payment.razorpay.enabled', value: false, description: 'Enable Razorpay payments', isPublic: false },
  { key: 'payment.paypal.enabled', value: false, description: 'Enable PayPal payments', isPublic: false },
  { key: 'payment.platform_fee_percentage', value: 10, description: 'Platform fee percentage', isPublic: false },
  { key: 'payment.min_amount_usd', value: 1, description: 'Minimum payment amount in USD', isPublic: true },
  { key: 'payment.max_amount_usd', value: 10000, description: 'Maximum payment amount in USD', isPublic: true },

  // Email/SMS provider configs
  { key: 'email.provider', value: 'sendgrid', description: 'Email provider (sendgrid, ses, mailgun)', isPublic: false },
  { key: 'email.from_address', value: 'noreply@astropro.com', description: 'Default from email address', isPublic: false },
  { key: 'email.from_name', value: 'AstroPro', description: 'Default from name', isPublic: false },
  { key: 'sms.provider', value: 'twilio', description: 'SMS provider (twilio, vonage)', isPublic: false },
  { key: 'sms.from_number', value: '', description: 'Default from phone number', isPublic: false },

  // Platform configs
  { key: 'platform.name', value: 'AstroPro', description: 'Platform display name', isPublic: true },
  { key: 'platform.support_email', value: 'support@astropro.com', description: 'Support contact email', isPublic: true },
  { key: 'platform.timezone', value: 'UTC', description: 'Default platform timezone', isPublic: true },
  { key: 'platform.currency', value: 'USD', description: 'Default platform currency', isPublic: true },
  { key: 'platform.session_timeout_minutes', value: 30, description: 'Session timeout in minutes', isPublic: false },

  // Rate limits
  { key: 'ratelimit.auth_per_minute', value: 10, description: 'Auth endpoints rate limit per minute', isPublic: false },
  { key: 'ratelimit.api_per_minute', value: 100, description: 'General API rate limit per minute', isPublic: false },
  { key: 'ratelimit.upload_per_minute', value: 5, description: 'File upload rate limit per minute', isPublic: false },

  // File upload
  { key: 'upload.max_file_size_mb', value: 10, description: 'Maximum file upload size in MB', isPublic: true },
  { key: 'upload.allowed_mime_types', value: ['image/jpeg', 'image/png', 'application/pdf', 'text/plain'], description: 'Allowed MIME types for uploads', isPublic: true },
  { key: 'upload.allowed_extensions', value: ['.jpg', '.jpeg', '.png', '.pdf', '.txt'], description: 'Allowed file extensions', isPublic: true },

  // Consultant settings
  { key: 'consultant.min_hourly_rate_usd', value: 10, description: 'Minimum consultant hourly rate in USD', isPublic: true },
  { key: 'consultant.max_hourly_rate_usd', value: 500, description: 'Maximum consultant hourly rate in USD', isPublic: true },
  { key: 'consultant.auto_verify_on_documents', value: false, description: 'Auto-verify consultants when documents uploaded', isPublic: false },
  { key: 'consultant.payout_minimum_usd', value: 50, description: 'Minimum payout amount for consultants in USD', isPublic: false },

  // Appointment settings
  { key: 'appointment.min_duration_minutes', value: 15, description: 'Minimum appointment duration in minutes', isPublic: true },
  { key: 'appointment.max_duration_minutes', value: 240, description: 'Maximum appointment duration in minutes', isPublic: true },
  { key: 'appointment.buffer_between_minutes', value: 15, description: 'Buffer time between appointments in minutes', isPublic: true },
  { key: 'appointment.cancellation_window_hours', value: 24, description: 'Cancellation window in hours before appointment', isPublic: true },
  { key: 'appointment.reminder_24h_enabled', value: true, description: 'Enable 24-hour appointment reminders', isPublic: false },
  { key: 'appointment.reminder_1h_enabled', value: true, description: 'Enable 1-hour appointment reminders', isPublic: false },

  // Referral program
  { key: 'referral.code_prefix', value: 'ASTRO', description: 'Prefix for generated referral codes', isPublic: true },
  { key: 'referral.max_uses', value: 100, description: 'Maximum uses per referral code', isPublic: true },
  { key: 'referral.code_valid_days', value: 365, description: 'Referral code validity in days', isPublic: true },
  { key: 'referral.reward_usd', value: 10, description: 'Reward paid per successful referral in USD', isPublic: false },

  // Meeting provider
  { key: 'meeting.provider', value: 'daily', description: 'Meeting provider (daily, agora)', isPublic: false },
  { key: 'meeting.default_duration_minutes', value: 30, description: 'Default meeting duration in minutes', isPublic: true },

  // Security
  { key: 'security.max_login_attempts', value: 5, description: 'Max failed login attempts before lockout', isPublic: false },
  { key: 'security.lockout_duration_minutes', value: 15, description: 'Account lockout duration in minutes', isPublic: false },
  { key: 'security.password_min_length', value: 8, description: 'Minimum password length', isPublic: true },
  { key: 'security.require_2fa_for_admins', value: true, description: 'Require 2FA for admin users', isPublic: false },
];

const LIMITS: Record<string, [number, number]> = {
  'payment.platform_fee_percentage': [0, 100],
  'consultant.payout_minimum_usd': [0, 100_000],
  'appointment.cancellation_window_hours': [0, 720],
};

/** A wrongly typed value would be ignored without a word, or lead to wrong charges. */
export function assertValidSetting(key: string, value: unknown): void {
  const known = DEFAULT_SETTINGS.find((setting) => setting.key === key);
  if (!known) return;
  const kind = (v: unknown) => (Array.isArray(v) ? 'list' : typeof v);
  if (kind(value) !== kind(known.value)) {
    throw new BadRequestException(`${key} must be a ${kind(known.value)}`);
  }
  const [min, max] = LIMITS[key] ?? [0, Number.MAX_SAFE_INTEGER];
  if (typeof value === 'number' && !(value >= min && value <= max)) {
    throw new BadRequestException(`${key} must be between ${min} and ${max}`);
  }
}
