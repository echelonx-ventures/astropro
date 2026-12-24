import type { PermissionLevel } from '@prisma/client';
import { isCountry } from '../../common/countries';
import { LANGUAGES } from '../../common/languages';
import { CURRENCIES } from '../payments/money';

/**
 * What can be allowed to a tenant. A new part of the configuration gets one
 * entry here, and its own code asks for it with `Access.can(area)`.
 */
export interface Area {
  id: string;
  label: string;
  description: string;
  levels: PermissionLevel[];
  limits: LimitDefinition[];
  /** Customers, consultants and their money: only for members of the tenant itself, never from above. */
  isAboutPeople?: boolean;
  /** What the tenant as a whole gets, not what one of its people may do. */
  isForWholeTenant?: boolean;
}

export interface LimitDefinition {
  key: string;
  label: string;
  /** list: only these. max: at most this number. */
  kind: 'list' | 'max';
  /** What a list has in it. */
  of?: 'countries' | 'currencies' | 'languages';
  /** All there are, where the website does not know them. */
  options?: string[];
}

const LEVELS: PermissionLevel[] = ['HIDDEN', 'VIEW', 'PROPOSE', 'CHANGE'];

/** Allows a tenant to use the platform's own account at a service, at the platform's cost. */
function platformService<Id extends string>(id: Id, name: string) {
  return {
    id: `platform-${id}` as const,
    label: `Use the platform's ${name}`,
    description: 'Without its own key, the tenant uses the account of the platform, which pays for it',
    levels: ['HIDDEN', 'CHANGE'] as PermissionLevel[],
    limits: [],
    isForWholeTenant: true,
  };
}

/** The area for a group of settings-catalog.ts that is `shared`. */
export const platformServiceArea = (groupId: string) => `platform-${groupId}` as AreaId;

export const AREAS = [
  {
    id: 'company',
    label: 'Name and company details',
    description: 'Name, legal name, tax number and contacts',
    levels: LEVELS,
    limits: [],
  },
  {
    id: 'brand',
    label: 'Brand and design',
    description: 'Logo, colour, fonts, and the top of the home page',
    levels: LEVELS,
    limits: [],
  },
  {
    id: 'pages',
    label: 'Pages and menus',
    description: 'Sections of the home page, menus and own pages',
    levels: LEVELS,
    limits: [],
  },
  {
    id: 'fields',
    label: 'Fields',
    description: 'What people can get help with, and what each field needs',
    levels: LEVELS,
    limits: [{ key: 'maxFields', label: 'Fields switched on, at most', kind: 'max' }],
  },
  {
    id: 'legal',
    label: 'Legal texts',
    description: 'Terms, privacy and refunds in its own words, and asking customers to accept them again',
    levels: LEVELS,
    limits: [],
  },
  {
    id: 'rules',
    label: 'Business rules',
    description: 'Commission, booking, cancellation, messages, reviews and referrals',
    levels: LEVELS,
    limits: [{ key: 'maxCommission', label: 'Commission in percent, at most', kind: 'max' }],
  },
  {
    id: 'countries',
    label: 'Countries',
    description: 'Where customers can book from',
    levels: LEVELS,
    limits: [{ key: 'allowed', label: 'Only these countries', kind: 'list', of: 'countries' }],
  },
  {
    id: 'currencies',
    label: 'Currencies',
    description: 'What prices can be in, with the smallest payout and the default for each country',
    levels: LEVELS,
    limits: [{ key: 'allowed', label: 'Only these currencies', kind: 'list', of: 'currencies', options: CURRENCIES }],
  },
  {
    id: 'languages',
    label: 'Languages',
    description: 'Which languages visitors can choose, and the words of every text',
    levels: LEVELS,
    limits: [{ key: 'allowed', label: 'Only these languages', kind: 'list', of: 'languages', options: LANGUAGES }],
  },
  {
    id: 'messages',
    label: 'Messages',
    description: 'The words of emails and other messages, and which of them are sent',
    levels: LEVELS,
    limits: [],
  },
  {
    id: 'ai',
    label: 'AI instructions',
    description: 'What the assistant of the AI chat is told',
    levels: LEVELS,
    limits: [],
  },
  {
    id: 'signin',
    label: 'Sign-in',
    description: 'With a password, Google, or a code by email or SMS, and whether new people can join',
    levels: LEVELS,
    limits: [],
  },
  {
    id: 'staff',
    label: 'People',
    description: 'Invite Admins and decide what each of them may do',
    levels: ['HIDDEN', 'VIEW', 'CHANGE'],
    limits: [],
  },
  {
    id: 'addresses',
    label: 'Web addresses',
    description: 'Sub-domain and own domains',
    levels: ['HIDDEN', 'VIEW', 'CHANGE'],
    limits: [{ key: 'maxDomains', label: 'Own domains, at most', kind: 'max' }],
  },
  {
    id: 'tenants',
    label: 'Tenants below',
    description: 'Create and manage platforms of its own',
    levels: ['HIDDEN', 'VIEW', 'CHANGE'],
    limits: [
      { key: 'maxTenants', label: 'Tenants in the whole branch, at most', kind: 'max' },
      { key: 'maxLevels', label: 'Levels below, at most', kind: 'max' },
    ],
  },
  {
    id: 'history',
    label: 'History',
    description: 'Who changed what, and when',
    levels: ['HIDDEN', 'VIEW'],
    limits: [],
  },
  {
    id: 'customers',
    label: 'Accounts',
    description: 'Look at accounts; suspend and delete them',
    levels: ['HIDDEN', 'VIEW', 'CHANGE'],
    limits: [],
    isAboutPeople: true,
  },
  {
    id: 'consultants',
    label: 'Consultants',
    description: 'Check identity documents, verify and pause consultants',
    levels: ['HIDDEN', 'VIEW', 'CHANGE'],
    limits: [],
    isAboutPeople: true,
  },
  {
    id: 'payments',
    label: 'Payments',
    description: 'Look at payments; refund them',
    levels: ['HIDDEN', 'VIEW', 'CHANGE'],
    limits: [],
    isAboutPeople: true,
  },
  {
    id: 'payouts',
    label: 'Payouts',
    description: 'Look at payouts to consultants; start and complete them',
    levels: ['HIDDEN', 'VIEW', 'CHANGE'],
    limits: [],
    isAboutPeople: true,
  },
  {
    id: 'reports',
    label: 'Reports',
    description: 'Overview, revenue and visits',
    levels: ['HIDDEN', 'VIEW'],
    limits: [],
    isAboutPeople: true,
  },
  {
    id: 'activity',
    label: 'Activity log',
    description: 'What people did on this platform',
    levels: ['HIDDEN', 'VIEW'],
    limits: [],
    isAboutPeople: true,
  },
  {
    id: 'services',
    label: 'Service keys',
    description: 'Accounts for payments, email, SMS, video, AI and Google sign-in',
    levels: ['HIDDEN', 'VIEW', 'CHANGE'],
    limits: [],
    // Whoever changes these decides where the money goes.
    isAboutPeople: true,
  },
  platformService('email', 'email'),
  platformService('sms', 'SMS'),
  platformService('video', 'video meetings'),
  platformService('ai', 'AI chat'),
] as const satisfies readonly Area[];

export type AreaId = (typeof AREAS)[number]['id'];
export type Limits = Record<string, number | string[]>;

export interface Permission {
  level: PermissionLevel;
  limits: Limits;
  canDelegate: boolean;
}

export const NOTHING: Permission = { level: 'HIDDEN', limits: {}, canDelegate: false };
export const EVERYTHING: Permission = { level: 'CHANGE', limits: {}, canDelegate: true };

export const findArea = (id: string): Area | undefined => AREAS.find((area) => area.id === id);

export const isAtLeast = (level: PermissionLevel, wanted: PermissionLevel) => LEVELS.indexOf(level) >= LEVELS.indexOf(wanted);

const lower = (a: PermissionLevel, b: PermissionLevel) => (isAtLeast(a, b) ? b : a);

/** The least of both. Nobody can have more than what is above them. */
export function least(a: Permission, b: Permission): Permission {
  const limits: Limits = { ...a.limits };
  for (const [key, value] of Object.entries(b.limits)) {
    const other = limits[key];
    if (other === undefined) limits[key] = value;
    else if (Array.isArray(other) && Array.isArray(value)) limits[key] = other.filter((item) => value.includes(item));
    else if (typeof other === 'number' && typeof value === 'number') limits[key] = Math.min(other, value);
    else throw new Error(`Limit "${key}" is not of the same kind everywhere`);
  }
  return { level: lower(a.level, b.level), limits, canDelegate: a.canDelegate && b.canDelegate };
}

/** Why `wanted` cannot be given by somebody who has `own`; null if it can. */
export function reasonAgainst(area: Area, wanted: Permission, own: Permission): string | null {
  if (!own.canDelegate) return `You may not pass on "${area.label}"`;
  if (!isAtLeast(own.level, wanted.level)) return `You cannot give more than you have in "${area.label}"`;
  for (const { key, label } of area.limits) {
    const limit = own.limits[key];
    const value = wanted.limits[key];
    // Left out: the limit above applies anyway.
    if (limit === undefined || value === undefined) continue;
    const isWithin = Array.isArray(limit)
      ? Array.isArray(value) && value.every((item) => limit.includes(item))
      : typeof value === 'number' && value <= limit;
    if (!isWithin) return `"${label}" goes beyond your own limit: ${Array.isArray(limit) ? limit.join(', ') || 'none' : limit}`;
  }
  return null;
}

/** Reads limits typed in by a person. Returns the reason if one of them is wrong. */
export function readLimits(area: Area, input: Record<string, unknown>): { limits: Limits } | { error: string } {
  const limits: Limits = {};
  for (const [key, value] of Object.entries(input)) {
    const definition = area.limits.find((limit) => limit.key === key);
    if (!definition) return { error: `"${area.label}" has no limit "${key}"` };
    if (value === null || value === undefined) continue;
    if (definition.kind === 'max') {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 1_000_000) {
        return { error: `"${definition.label}" has to be a whole number` };
      }
      limits[key] = value;
    } else {
      const isKnown = (item: unknown) => typeof item === 'string' && (definition.options?.includes(item) ?? isCountry(item));
      if (!Array.isArray(value) || value.length > 300 || !value.every(isKnown)) {
        return { error: `"${definition.label}" has to be a list of official codes` };
      }
      limits[key] = [...new Set(value as string[])].sort();
    }
  }
  return { limits };
}
