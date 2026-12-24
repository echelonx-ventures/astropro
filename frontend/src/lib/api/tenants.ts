import { api } from './client';
import type { Setting, SettingGroup, SettingValue } from './types';

export type Level = 'HIDDEN' | 'VIEW' | 'PROPOSE' | 'CHANGE';
export type TenantStatus = 'PREPARING' | 'LIVE' | 'PAUSED' | 'CLOSED';
export type TenantRole = 'OWNER' | 'ADMIN';
/** Parts of the configuration that are drawn from a list of the server. */
export type ConfigurationArea = 'brand' | 'pages' | 'fields' | 'currencies' | 'languages' | 'messages' | 'ai' | 'signin' | 'legal' | 'rules';
export type AreaId = ConfigurationArea | 'company' | 'countries' | 'staff' | 'addresses' | 'tenants' | 'history' | 'services' | PlatformServiceArea | DataAreaId;
/** Whether the tenant may use the platform's own account at a service. */
type PlatformServiceArea = `platform-${'email' | 'sms' | 'video' | 'ai'}`;
/** Areas that hold customers, consultants and their money. */
export type DataAreaId = 'customers' | 'consultants' | 'payments' | 'payouts' | 'reports' | 'activity';
export type Limits = Record<string, number | string[]>;

export interface Permission {
  level: Level;
  limits: Limits;
  canDelegate: boolean;
}

export interface Area {
  id: AreaId;
  label: string;
  description: string;
  levels: Level[];
  limits: Array<{ key: string; label: string; kind: 'list' | 'max'; of?: 'countries' | 'currencies' | 'languages'; options?: string[] }>;
  /** About the tenant as a whole, not about what one of its people may do. */
  isForWholeTenant?: boolean;
}

export interface TenantListItem {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  status: TenantStatus;
  effectiveStatus: TenantStatus;
  countries: string[];
  people: number;
  createdAt: string;
}

export interface TenantPermission extends Permission {
  area: AreaId;
  isLocked: boolean;
  /** After everything above the tenant is taken into account. */
  effective: Permission;
  mayGive: Permission;
}

export interface TenantMember {
  id: string;
  role: TenantRole;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
  twoFactorEnabled: boolean;
  /** null for an Owner, who has everything the tenant may do. */
  permissions: Partial<Record<AreaId, Level>> | null;
}

export interface Company {
  legalName?: string;
  taxNumber?: string;
  address?: string;
  phone?: string;
  contactEmail?: string;
  law?: string;
  complaintsOfficer?: string;
}

/** Who has accepted a legal text. */
export interface ConsentState {
  page: 'terms' | 'privacy';
  version: string;
  /** null: nobody is asked. */
  askedAt: string | null;
  people: number;
  accepted: number;
}

export interface TenantChanges {
  name?: string;
  company?: Company;
  countries?: string[];
  settings?: Record<string, SettingValue>;
  texts?: TextChanges;
}

/** By language and original text; null goes back to the text that comes with the website. */
export type TextChanges = Record<string, Record<string, string | null>>;

export interface MessagePart {
  part: string;
  key: string;
  /** In the language of the code. */
  source: string;
  /** What comes with the platform in the chosen language. */
  shipped: string | null;
}

export interface MessageTexts {
  /** What can be filled in everywhere. */
  common: string[];
  layout: MessagePart[];
  messages: Array<{ id: string; label: string; to: string; isRequired: boolean; values: string[]; channels: string[]; parts: MessagePart[] }>;
  own: Record<string, string>;
  platform: Record<string, string>;
}

interface MessageExample {
  language: string;
  texts: Record<string, string>;
}

export interface TenantDomain {
  id: string;
  host: string;
  verifiedAt: string | null;
  /** Links in messages use it. */
  isMain: boolean;
  record: { name: string; type: string; value: string };
}

/** Parts that this person may not see are null. */
export interface Tenant {
  id: string;
  name: string;
  status: TenantStatus;
  effectiveStatus: TenantStatus;
  createdAt: string;
  /** The platform's own site. */
  isMain: boolean;
  isSuperAdmin: boolean;
  managesFromAbove: boolean;
  seesTotals: boolean;
  /** A Super Admin says why before opening its data. */
  needsReason: boolean;
  areas: Area[];
  can: Record<AreaId, Permission>;
  company: Company | null;
  countries: string[] | null;
  addresses: { slug: string; host: string; target: string; domains: TenantDomain[] } | null;
  people: {
    members: TenantMember[];
    invitations: Array<{ id: string; email: string; role: TenantRole; expiresAt: string }>;
    mayGive: Record<AreaId, Permission>;
  } | null;
  permissions: TenantPermission[] | null;
  proposals: Array<{
    id: string;
    changes: Omit<TenantChanges, 'settings' | 'texts'>;
    texts: TextChanges;
    settings: Array<{ label: string; type: Setting['type']; value: SettingValue }>;
    createdAt: string;
  }>;
  missing: string[];
}

export interface TenantService extends SettingGroup {
  usesPlatform: boolean;
  mayUsePlatform: boolean;
}

export interface TenantTotals {
  id: string;
  name: string;
  accounts: number;
  consultants: number;
  bookings: number;
  received: Array<{ currency: string; amount: number }>;
}

export interface HistoryEntry {
  id: number;
  action: string;
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
  createdAt: string;
  by: string | null;
}

const at = (id: string, rest = '') => `/tenants/${id}${rest}`;

export const tenantsApi = {
  list: () => api.get<{ items: TenantListItem[]; canCreateAtTop: boolean }>('/tenants'),
  get: (id: string) => api.get<Tenant>(at(id)),
  history: (id: string, page: number) => api.get<{ items: HistoryEntry[]; total: number; pages: number }>(at(id, `/history?page=${page}`)),
  totals: (id: string) => api.get<{ items: TenantTotals[] }>(at(id, '/totals')),
  visit: (id: string, reason: string) => api.post(at(id, '/visits'), { reason }),
  create: (input: { parentId?: string; name: string; slug: string; preset?: string }) => api.post<{ id: string }>('/tenants', input),
  update: (id: string, changes: TenantChanges) => api.patch<{ proposed: boolean }>(at(id), changes),
  decide: (id: string, proposalId: string, approve: boolean) => api.post(at(id, `/proposals/${proposalId}`), { approve }),
  setStatus: (id: string, status: TenantStatus) => api.put(at(id, '/status'), { status }),
  move: (id: string, parentId: string | null) => api.put(at(id, '/parent'), { parentId }),
  setPermission: (id: string, area: AreaId, permission: Permission & { isLocked: boolean }) =>
    api.put(at(id, `/permissions/${area}`), permission),

  invite: (id: string, email: string, role: TenantRole) => api.post<{ emailed: boolean }>(at(id, '/invitations'), { email, role }),
  withdraw: (id: string, invitationId: string) => api.delete(at(id, `/invitations/${invitationId}`)),
  removeMember: (id: string, memberId: string) => api.delete(at(id, `/members/${memberId}`)),
  setMemberPermission: (id: string, memberId: string, area: AreaId, level: Level) =>
    api.put(at(id, `/members/${memberId}/permissions/${area}`), { level }),

  setSlug: (id: string, slug: string) => api.put(at(id, '/slug'), { slug }),
  addDomain: (id: string, host: string) => api.post(at(id, '/domains'), { host }),
  verifyDomain: (id: string, domainId: string) => api.post(at(id, `/domains/${domainId}/verify`), {}),
  removeDomain: (id: string, domainId: string) => api.delete(at(id, `/domains/${domainId}`)),

  /** null: the sub-domain. */
  setMainAddress: (id: string, domainId: string | null) => api.put(at(id, '/main-address'), { domainId }),

  settings: (id: string) => api.get<SettingGroup[]>(at(id, '/settings')),
  consents: (id: string) => api.get<ConsentState[]>(at(id, '/consents')),
  askForConsent: (id: string, page: ConsentState['page']) => api.post<ConsentState[]>(at(id, `/consents/${page}/ask`), {}),
  stopAskingForConsent: (id: string, page: ConsentState['page']) => api.post<ConsentState[]>(at(id, `/consents/${page}/stop`), {}),
  presets: () => api.get<string[]>('/tenants/presets'),
  addPicture: (id: string, file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.upload<{ path: string }>(at(id, '/pictures'), form);
  },

  services: (id: string) => api.get<TenantService[]>(at(id, '/services')),
  /** Its own words in one language, and those of the platform. */
  texts: (id: string, language: string) => api.get<{ own: Record<string, string>; platform: Record<string, string> }>(at(id, `/texts/${language}`)),
  messages: (id: string, language: string) => api.get<MessageTexts>(at(id, `/messages/${language}`)),
  previewMessage: (id: string, message: string, example: MessageExample) =>
    api.post<{ subject: string; text: string; sms: string; html: string }>(at(id, `/messages/${message}/preview`), example),
  testMessage: (id: string, message: string, example: MessageExample) => api.post<{ sentTo: string }>(at(id, `/messages/${message}/test`), example),
  updateServices: (id: string, changes: Record<string, SettingValue>) => api.patch<TenantService[]>(at(id, '/services'), { changes }),
  testService: (id: string, service: string) => api.post<{ ok: boolean; message: string }>(at(id, `/services/test/${service}`), {}),

  myInvitations: () =>
    api.get<{ items: Array<{ id: string; tenant: string; role: TenantRole; expiresAt: string }> }>('/tenant-invitations'),
  answer: (id: string, approve: boolean) => api.post(`/tenant-invitations/${id}/answer`, { approve }),
};
