/**
 * Everything that can be changed under Admin > Settings and on the page of a
 * tenant. The pages are drawn from this list, so a new setting needs one entry
 * here and nothing else.
 */
export interface SettingDefinition {
  key: string;
  label: string;
  hint?: string;
  /** secret: stored encrypted, and never sent to the browser again. */
  type: 'text' | 'long' | 'email' | 'secret' | 'number' | 'boolean' | 'choice' | 'color' | 'image';
  /**
   * Where the code reads it from ConfigService. What is saved replaces the value
   * from the environment there, at once and in every process.
   */
  config?: string;
  /** For settings without `config`, which are read through PlatformSettingsService. */
  default?: string | number | boolean;
  min?: number;
  max?: number;
  /** Whole numbers only, unless this is set. */
  decimals?: boolean;
  options?: string[];
  /** A tenant that has not chosen this itself gets what the platform uses. Never for keys or accounts. */
  isPreset?: boolean;
  /** Counts for a tenant also while it uses the platform's keys. */
  isOwnAlways?: boolean;
}

export interface SettingGroup {
  id: string;
  title: string;
  description: string;
  /** An address of ours that has to be entered at the service. */
  address?: { label: string; path: string };
  /** service-check.ts can try out whether the keys work. */
  canTest?: boolean;
  /**
   * Whether tenants have this for themselves. own: only with their own keys.
   * shared: with their own keys, or with the platform's where that is allowed
   * (permissions.ts, "platform-" and the id). Left out: the same for everybody.
   */
  forTenants?: 'own' | 'shared';
  /**
   * Every tenant can have its own, if it is allowed this area (permissions.ts).
   * A rule that it did not set is the one of the platform. A brand or a legal
   * text is never that of somebody else: then the default counts.
   */
  area?: 'brand' | 'legal' | 'rules';
  settings: SettingDefinition[];
}

/** A service setting: its key is the place in ConfigService it fills. */
const service = (
  key: string,
  label: string,
  type: SettingDefinition['type'] = 'secret',
  more: Partial<SettingDefinition> = {},
): SettingDefinition => ({ key, label, type, config: key, ...more });

const webhook = (gateway: string) => ({ label: 'Webhook address', path: `/payments/webhooks/${gateway}` });

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: 'stripe',
    forTenants: 'own',
    title: 'Stripe',
    description: 'Card payments. Customers can choose Stripe as soon as the secret key is saved.',
    address: webhook('stripe'),
    canTest: true,
    settings: [
      service('payment.stripeSecretKey', 'Secret key', 'secret', { hint: 'Starts with sk_live_ or sk_test_' }),
      service('payment.stripeWebhookSecret', 'Webhook signing secret', 'secret', { hint: 'Starts with whsec_' }),
    ],
  },
  {
    id: 'razorpay',
    forTenants: 'own',
    title: 'Razorpay',
    description: 'Cards, UPI and net banking in India.',
    address: webhook('razorpay'),
    canTest: true,
    settings: [
      service('payment.razorpayKeyId', 'Key ID', 'text'),
      service('payment.razorpayKeySecret', 'Key secret'),
      service('payment.razorpayWebhookSecret', 'Webhook secret'),
    ],
  },
  {
    id: 'paypal',
    forTenants: 'own',
    title: 'PayPal',
    description: 'PayPal accounts and cards.',
    address: webhook('paypal'),
    canTest: true,
    settings: [
      service('payment.paypalClientId', 'Client ID', 'text'),
      service('payment.paypalClientSecret', 'Client secret'),
      service('payment.paypalWebhookId', 'Webhook ID', 'text'),
      service('payment.paypalMode', 'Mode', 'choice', { options: ['sandbox', 'live'], hint: 'sandbox moves no real money' }),
    ],
  },
  {
    id: 'email',
    forTenants: 'shared',
    title: 'Email (SendGrid)',
    description: 'Password resets, receipts, reminders and the contact form.',
    canTest: true,
    settings: [
      service('email.sendgridApiKey', 'API key'),
      service('email.fromEmail', 'Sender address', 'email', { hint: 'Has to be verified at SendGrid' }),
      service('email.fromName', 'Sender name', 'text', { isOwnAlways: true }),
      service('email.supportEmail', 'Contact form goes to', 'email', { isOwnAlways: true }),
    ],
  },
  {
    id: 'sms',
    forTenants: 'shared',
    title: 'SMS (Twilio)',
    description: 'Text messages.',
    canTest: true,
    settings: [
      service('sms.twilioAccountSid', 'Account SID', 'text'),
      service('sms.twilioAuthToken', 'Auth token'),
      service('sms.twilioPhoneNumber', 'Sender number', 'text', { hint: 'With country code, such as +14155550100' }),
    ],
  },
  {
    id: 'video',
    forTenants: 'shared',
    title: 'Video meetings (Daily.co)',
    description: 'Each paid appointment gets its own room.',
    canTest: true,
    settings: [service('meeting.dailyApiKey', 'API key')],
  },
  {
    id: 'ai',
    forTenants: 'shared',
    title: 'AI chat',
    description: 'OpenRouter is used when both keys are saved.',
    canTest: true,
    settings: [
      service('ai.openaiApiKey', 'OpenAI API key'),
      service('ai.openaiModel', 'OpenAI model', 'text', { isPreset: true }),
      service('ai.openrouterApiKey', 'OpenRouter API key'),
      service('ai.openrouterModel', 'OpenRouter model', 'text', { isPreset: true }),
      service('ai.maxTokensPerMessage', 'Longest answer, in tokens', 'number', { min: 100, max: 16_000, isPreset: true }),
      service('ai.temperature', 'Temperature', 'number', { min: 0, max: 2, decimals: true, hint: 'Low is precise, high is creative', isPreset: true }),
    ],
  },
  {
    id: 'google',
    forTenants: 'own',
    title: 'Google sign-in',
    description: 'The Google button appears when both values are saved.',
    address: { label: 'Authorized redirect URI', path: '/auth/oauth/google/callback' },
    settings: [
      service('oauth.googleClientId', 'Client ID', 'text'),
      service('oauth.googleClientSecret', 'Client secret'),
    ],
  },
  {
    id: 'money',
    area: 'rules',
    title: 'Fees and payouts',
    description: 'Changes apply to new payments and payouts.',
    settings: [
      {
        key: 'payment.platform_fee_percentage',
        label: 'Commission kept from consultants, in percent',
        type: 'number',
        config: 'payment.platformFeePercentage',
        min: 0,
        max: 100,
        decimals: true,
      },
      { key: 'consultant.payout_minimum_usd', label: 'Smallest payout, in USD', type: 'number', default: 50, min: 0, max: 100_000 },
    ],
  },
  {
    id: 'appointments',
    area: 'rules',
    title: 'Appointments',
    description: 'Stopping new bookings keeps the appointments that exist.',
    settings: [
      { key: 'feature.enable_appointments', label: 'Customers can book', type: 'boolean', default: true },
      {
        key: 'feature.require_verified_email',
        label: 'Only customers with a confirmed email address can book',
        hint: 'Needs working email: without it nobody can confirm',
        type: 'boolean',
        default: true,
      },
      {
        key: 'appointment.payment_hold_minutes',
        label: 'Keep an unpaid booking for this many minutes',
        hint: 'Then the time is free for others again',
        type: 'number',
        default: 30,
        min: 5,
        max: 1440,
      },
      {
        key: 'appointment.max_unpaid_bookings',
        label: 'Upcoming bookings a customer can have that are free or not paid',
        type: 'number',
        default: 3,
        min: 1,
        max: 100,
      },
      {
        key: 'appointment.cancellation_window_hours',
        label: 'Free cancellation until this many hours before',
        hint: 'Used for consultants who have not chosen their own',
        type: 'number',
        default: 24,
        min: 0,
        max: 720,
      },
      { key: 'appointment.reminder_24h_enabled', label: 'Remind a day before', type: 'boolean', default: true },
      { key: 'appointment.reminder_1h_enabled', label: 'Remind an hour before', type: 'boolean', default: true },
    ],
  },
  {
    id: 'features',
    area: 'rules',
    title: 'Messages, reviews and AI chat',
    description: 'Switching something off keeps what exists already.',
    settings: [
      { key: 'feature.enable_messaging', label: 'Messages between customers and consultants', type: 'boolean', default: true },
      { key: 'messaging.max_message_length', label: 'Longest message, in characters', type: 'number', default: 2000, min: 1, max: 5000 },
      { key: 'feature.enable_reviews', label: 'Reviews', type: 'boolean', default: true },
      { key: 'feature.enable_ai_chat', label: 'AI chat', type: 'boolean', default: true },
    ],
  },
  {
    id: 'referrals',
    area: 'rules',
    title: 'Referrals',
    description: 'Changes apply to new codes and rewards.',
    settings: [
      { key: 'referral.code_prefix', label: 'Codes start with', type: 'text', default: 'ASTRO' },
      { key: 'referral.max_uses', label: 'Uses per code', type: 'number', default: 100, min: 1, max: 100_000 },
      { key: 'referral.code_valid_days', label: 'Days a code is valid', type: 'number', default: 365, min: 1, max: 3650 },
      { key: 'referral.reward_usd', label: 'Reward, in USD', type: 'number', default: 10, min: 0, max: 1000, decimals: true },
    ],
  },
];

/** Where legal pages are, and what their text is saved as. */
export const LEGAL_PAGES = ['terms', 'privacy', 'refunds'] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];
export const LEGAL_TEXT_LENGTH = 30_000;

const legalText = (page: LegalPage, title: string): SettingGroup => ({
  id: page,
  area: 'legal',
  title,
  description: 'Leave it empty to use the standard text with your company details. Have a lawyer check either one.',
  settings: [{ key: `legal.${page}`, label: 'Own text', type: 'long', hint: 'Markdown: ## for a heading, - for a list, **bold**' }],
});

SETTING_GROUPS.push(
  {
    id: 'brand',
    area: 'brand',
    title: 'Look and home page',
    description: 'The name is under Details.',
    settings: [
      { key: 'brand.color', label: 'Main colour', type: 'color', hint: 'Buttons, links and emails. Made darker or lighter where it would be hard to read' },
      { key: 'brand.logo', label: 'Logo', type: 'image', hint: 'JPEG or PNG, up to 2 MB' },
      { key: 'brand.logo_has_name', label: 'The logo already shows the name', type: 'boolean', default: false },
      { key: 'brand.headline', label: 'Headline of the home page', type: 'text', default: 'Expert consultation, on your schedule' },
      {
        key: 'brand.intro',
        label: 'Text below the headline',
        type: 'text',
        hint: 'Search engines show it too',
        default: 'Talk to a consultant by video. Book, pay and share documents in one place.',
      },
    ],
  },
  legalText('terms', 'Terms of Service'),
  legalText('privacy', 'Privacy Policy'),
  legalText('refunds', 'Cancellation and Refund Policy'),
);

/** What a tenant decides about itself, apart from its service keys. */
export const AREA_GROUPS = SETTING_GROUPS.filter(({ area }) => area);
/** What Admin > Settings changes. The brand and legal texts of the main platform are on its page, as for every tenant. */
export const ADMIN_GROUPS = SETTING_GROUPS.filter(({ area }) => !area || area === 'rules');
export const groupOf = (setting: SettingDefinition) => SETTING_GROUPS.find(({ settings }) => settings.includes(setting))!;

export const TENANT_GROUPS = SETTING_GROUPS.filter(({ forTenants }) => forTenants);

export const SETTINGS = new Map(SETTING_GROUPS.flatMap(({ settings }) => settings).map((setting) => [setting.key, setting]));

/** What is wrong with the value, or null. */
export function settingProblem(setting: SettingDefinition, value: unknown): string | null {
  const { type, label, min = 0, max = Number.MAX_SAFE_INTEGER } = setting;
  if (type === 'boolean') return typeof value === 'boolean' ? null : `${label} must be on or off`;
  if (type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return `${label} must be a number`;
    if (value < min || value > max) return `${label} must be between ${min} and ${max}`;
    return setting.decimals || Number.isInteger(value) ? null : `${label} must be a whole number`;
  }
  const longest = type === 'long' ? LEGAL_TEXT_LENGTH : 500;
  if (typeof value !== 'string' || !value.trim() || value.length > longest) return `${label} must be text of up to ${longest} characters`;
  if (type === 'color') return /^#[0-9a-f]{6}$/i.test(value) ? null : `${label} must be a colour such as #1d4ed8`;
  if (type === 'image') return /^\/users\/avatars\/[a-f0-9]{32}\.(png|jpg)$/.test(value) ? null : `${label} has to be uploaded`;
  if (type === 'choice') return setting.options!.includes(value) ? null : `${label} must be one of: ${setting.options!.join(', ')}`;
  if (type === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : `${label} must be an email address`;
  // A line break or a space inside a key comes from copying too much.
  if (type === 'secret' && /\s/.test(value.trim())) return `${label} must not contain spaces`;
  return null;
}
