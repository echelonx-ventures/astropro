/**
 * Every message that customers and consultants get. A new one needs an entry
 * here, and a call of NotificationsService.queueMessage() where it happens.
 * Tenants can change each text and switch channels off; what they write is kept
 * in tenant_translations, under messageKey().
 */
export type Channel = 'in_app' | 'email' | 'sms';
export const CHANNELS: Channel[] = ['in_app', 'email', 'sms'];
export const CHANNEL_NAMES: Record<Channel, string> = { in_app: 'on the site', email: 'by email', sms: 'by SMS' };

export type Part = 'subject' | 'text' | 'button' | 'sms' | 'greeting' | 'footer' | 'copy';

interface Definition {
  label: string;
  to: 'customer' | 'consultant' | 'both';
  subject: string;
  text: string;
  /** Opens a page of the site, or the address in {link}. */
  button?: { label: string; opens: string };
  /** What is filled in, with an example for the preview. */
  values?: Record<string, string>;
  /** Where it can go, and whether it does unless a tenant decides otherwise. */
  channels: Partial<Record<Channel, boolean>>;
  /** Nobody could sign in without it. */
  isRequired?: boolean;
}

const EVERYWHERE = { in_app: true, email: true, sms: false };
const ON_THE_SITE = { in_app: true, email: false };
const reference = 'APT-20270115-4F2A';
const amount = '₹900';
const time = 'Friday, 15 January 2027 at 5:30 pm';
const appointment = { label: 'View appointment', opens: '/appointments/{appointmentId}' };
const work = { label: 'View appointment', opens: '/consultant/appointments/{appointmentId}' };

const define = <Id extends string>(messages: Record<Id, Definition>) => messages;

export const MESSAGES = define({
  verify_email: {
    label: 'Confirm the email address',
    to: 'both',
    subject: 'Confirm your email address',
    text: 'Thank you for joining {site}. Please confirm that this is your email address. You need this to book appointments.\n\nThe link works for {hours} hours. If you did not create this account, please ignore this email.',
    button: { label: 'Confirm email address', opens: '{link}' },
    values: { hours: '24' },
    channels: { email: true },
    isRequired: true,
  },
  password_reset: {
    label: 'Choose a new password',
    to: 'both',
    subject: 'Reset your password',
    text: 'You asked for a new password for your account at {site}.\n\nThe link works once, and for {hours} hours at most. If this was not you, please ignore this email: your password stays as it is.',
    button: { label: 'Choose a new password', opens: '{link}' },
    values: { hours: '1' },
    channels: { email: true },
    isRequired: true,
  },
  sign_in_code: {
    label: 'Code to sign in',
    to: 'both',
    subject: '{code} is your code',
    text: 'Your code for {site} is {code}. It works for {minutes} minutes.\n\nNever give it to anybody. If you did not ask for it, please ignore this message.',
    values: { code: '482913', minutes: '10' },
    channels: { email: true, sms: true },
    isRequired: true,
  },
  welcome: {
    label: 'Welcome, after the address was confirmed',
    to: 'both',
    subject: 'Welcome to {site}!',
    text: 'Your email address is confirmed, and your account is ready. You can now find a consultant and book an appointment.',
    button: { label: 'Find a consultant', opens: '/consultants' },
    channels: { email: true },
  },
  payment_received: {
    label: 'Payment received',
    to: 'customer',
    subject: 'Payment received',
    text: 'We received your payment of {amount}. Your appointment {reference} is confirmed.',
    button: appointment,
    values: { amount, reference },
    channels: EVERYWHERE,
  },
  payment_refunded: {
    label: 'Refund sent',
    to: 'customer',
    subject: 'Refund sent',
    text: 'We refunded {amount}. It can take a few days to appear in your account.',
    values: { amount },
    channels: EVERYWHERE,
  },
  appointment_reminder_24h: {
    label: 'Reminder a day before, to the customer',
    to: 'customer',
    subject: 'Your appointment is tomorrow',
    text: 'Your appointment with {consultant} starts on {time}. You can join from its page.',
    button: appointment,
    values: { consultant: 'Meera Rao', time, reference },
    channels: EVERYWHERE,
  },
  appointment_reminder_1h: {
    label: 'Reminder an hour before, to the customer',
    to: 'customer',
    subject: 'Your appointment starts in an hour',
    text: 'Your appointment with {consultant} starts on {time}. You can join from its page.',
    button: appointment,
    values: { consultant: 'Meera Rao', time, reference },
    channels: EVERYWHERE,
  },
  appointment_cancelled_by_consultant: {
    label: 'The consultant cancelled',
    to: 'customer',
    subject: 'Your consultant cancelled the appointment',
    text: 'Appointment {reference} was cancelled. Reason: {reason}',
    button: appointment,
    values: { reference, reason: 'I am ill' },
    channels: EVERYWHERE,
  },
  appointment_cancelled_refund: {
    label: 'The consultant cancelled, with a refund',
    to: 'customer',
    subject: 'Your consultant cancelled the appointment',
    text: 'Appointment {reference} was cancelled. Reason: {reason}\n\nWhat you paid is being refunded in full.',
    button: appointment,
    values: { reference, reason: 'I am ill' },
    channels: EVERYWHERE,
  },
  appointment_expired: {
    label: 'Not paid in time',
    to: 'customer',
    subject: 'Your booking has expired',
    text: 'Appointment {reference} was not paid in time, so the time was released. You have not been charged. You can book again at any time.',
    button: { label: 'Find a consultant', opens: '/consultants' },
    values: { reference },
    channels: EVERYWHERE,
  },
  appointment_completed: {
    label: 'After the appointment',
    to: 'customer',
    subject: 'How was your consultation?',
    text: 'Appointment {reference} is complete. You can now leave a review.',
    button: { label: 'Leave a review', opens: '/appointments/{appointmentId}' },
    values: { reference },
    channels: EVERYWHERE,
  },
  appointment_no_show: {
    label: 'The customer did not come',
    to: 'customer',
    subject: 'You were marked as absent',
    text: 'Your consultant recorded that you did not attend appointment {reference}. If that is wrong, please contact support.',
    button: { label: 'Contact support', opens: '/contact' },
    values: { reference },
    channels: EVERYWHERE,
  },
  document_shared: {
    label: 'A document was shared',
    to: 'both',
    subject: 'A document was shared with you',
    text: '{name} shared "{document}" with you. You find it under Documents.',
    button: { label: 'Open documents', opens: '/documents' },
    values: { name: 'Asha Rao', document: 'Birth certificate.pdf' },
    channels: ON_THE_SITE,
  },
  new_message: {
    label: 'New chat message',
    to: 'both',
    subject: 'New message',
    text: '{message}',
    button: { label: 'Open messages', opens: '/messages' },
    values: { message: 'Thank you, see you on Friday.' },
    channels: ON_THE_SITE,
  },
  appointment_confirmed: {
    label: 'New appointment',
    to: 'consultant',
    subject: 'New confirmed appointment',
    text: 'Appointment {reference} on {time} is confirmed.',
    button: work,
    values: { reference, time },
    channels: EVERYWHERE,
  },
  appointment_cancelled: {
    label: 'The customer cancelled',
    to: 'consultant',
    subject: 'Appointment cancelled by the customer',
    text: 'Appointment {reference} was cancelled. Reason: {reason}',
    button: work,
    values: { reference, reason: 'Something came up' },
    channels: EVERYWHERE,
  },
  appointment_rescheduled: {
    label: 'The customer moved the appointment',
    to: 'consultant',
    subject: 'Appointment moved',
    text: 'The customer moved appointment {reference} to {time}.',
    button: work,
    values: { reference, time },
    channels: EVERYWHERE,
  },
  appointment_reminder_24h_consultant: {
    label: 'Reminder a day before, to the consultant',
    to: 'consultant',
    subject: 'You have an appointment tomorrow',
    text: 'Appointment {reference} starts on {time}.',
    button: work,
    values: { reference, time },
    channels: EVERYWHERE,
  },
  appointment_reminder_1h_consultant: {
    label: 'Reminder an hour before, to the consultant',
    to: 'consultant',
    subject: 'You have an appointment in an hour',
    text: 'Appointment {reference} starts on {time}.',
    button: work,
    values: { reference, time },
    channels: EVERYWHERE,
  },
  review_created: {
    label: 'New review',
    to: 'consultant',
    subject: 'New review received',
    text: 'A customer gave you {stars} of 5 stars.',
    button: { label: 'Read reviews', opens: '/consultant/reviews' },
    values: { stars: '5' },
    channels: ON_THE_SITE,
  },
  consultant_verified: {
    label: 'Application approved',
    to: 'consultant',
    subject: 'Your consultant application was approved',
    text: 'Your profile is now in the directory and customers can book you.',
    button: { label: 'Open dashboard', opens: '/consultant/dashboard' },
    channels: EVERYWHERE,
  },
  consultant_rejected: {
    label: 'Application not approved',
    to: 'consultant',
    subject: 'Your consultant application was not approved',
    text: 'Reason: {reason}\n\nYou can correct your application and send it again.',
    button: { label: 'Open application', opens: '/consultant/onboarding' },
    values: { reason: 'The licence number could not be found' },
    channels: EVERYWHERE,
  },
  kyc_rejected: {
    label: 'A document has to be sent again',
    to: 'consultant',
    subject: 'A document needs to be sent again',
    text: 'We could not accept a document you sent. Reason: {reason}',
    button: { label: 'Send it again', opens: '/consultant/onboarding' },
    values: { reason: 'The picture is not sharp enough' },
    channels: EVERYWHERE,
  },
  payout_completed: {
    label: 'Payout sent',
    to: 'consultant',
    subject: 'Payout completed',
    text: 'Your payout {reference} for {amount} has been transferred.',
    button: { label: 'View earnings', opens: '/consultant/earnings' },
    values: { reference: 'PO-20270115-81C3', amount },
    channels: EVERYWHERE,
  },
  payout_cancelled: {
    label: 'Payout cancelled',
    to: 'consultant',
    subject: 'Payout cancelled',
    text: 'Your payout {reference} for {amount} was cancelled. Reason: {reason}\n\nYou can request it again.',
    button: { label: 'View earnings', opens: '/consultant/earnings' },
    values: { reference: 'PO-20270115-81C3', amount, reason: 'The account number is wrong' },
    channels: EVERYWHERE,
  },
});

export type MessageId = keyof typeof MESSAGES;
export const MESSAGE_IDS = Object.keys(MESSAGES) as MessageId[];
export const isMessage = (id: string): id is MessageId => (MESSAGE_IDS as string[]).includes(id);
export const messageOf = (id: MessageId): Definition => MESSAGES[id];

/** Around the text of every email. */
export const LAYOUT_ID = 'layout';
export const LAYOUT: Partial<Record<Part, string>> = {
  greeting: 'Hello {firstName},',
  copy: 'If the button does not work, open this address:',
  footer: '© {year} {site}',
};

/** Can be used in every text. */
export const COMMON_VALUES = { firstName: 'Asha', site: 'Our site', year: '2027' };

const PREFIX = 'message:';
export const isMessageKey = (key: string) => key.startsWith(PREFIX);
export const messageKey = (id: string, part: Part) => `${PREFIX}${id}.${part}`;

/** The texts that come with the code. An SMS is the text of the message, unless a tenant writes a shorter one. */
export function sourceParts(id: string): Partial<Record<Part, string>> | null {
  if (id === LAYOUT_ID) return LAYOUT;
  if (!isMessage(id)) return null;
  const { subject, text, button, channels } = messageOf(id);
  return { subject, text, ...(button && { button: button.label }), ...('sms' in channels && { sms: `{site}: ${text.replace(/\s+/g, ' ')}` }) };
}

const LONGEST: Record<Part, number> = { subject: 200, text: 5_000, button: 60, sms: 600, greeting: 200, copy: 200, footer: 1_000 };

/** What is wrong with the own text of a message, or null. Values may be left out, but not made up. */
export function messageProblem(key: string, text: string): string | null {
  const [, id, part] = /^message:(\w+)\.(\w+)$/.exec(key) ?? [];
  const parts = id ? sourceParts(id) : null;
  if (!parts || !(part in parts)) return `There is no message ${key.slice(0, 60)}`;
  const label = id === LAYOUT_ID ? 'All emails' : messageOf(id as MessageId).label;
  const longest = LONGEST[part as Part];
  if (text.length > longest) return `${label}: the ${part} can have up to ${longest} characters`;
  const known = Object.keys({ ...COMMON_VALUES, ...(id !== LAYOUT_ID && messageOf(id as MessageId).values) });
  const unknown = [...text.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]).filter((name) => !known.includes(name));
  return unknown.length ? `${label}: {${unknown[0]}} is not known here. You can use ${known.map((name) => `{${name}}`).join(', ')}` : null;
}

/** For the history. */
export function describeMessageKey(key: string): string {
  const [, id, part] = /^message:(\w+)\.(\w+)$/.exec(key) ?? [];
  if (id === LAYOUT_ID) return `All emails, ${part}`;
  return id && isMessage(id) ? `${messageOf(id as MessageId).label}, ${part}` : key;
}

/** Setting that switches a channel on or off. */
export const channelSetting = (id: MessageId, channel: Channel) => `messages.${id}.${channel}`;
