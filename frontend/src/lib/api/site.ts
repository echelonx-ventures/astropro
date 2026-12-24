import { api } from './client';

export interface Company {
  legalName?: string;
  address?: string;
  phone?: string;
  contactEmail?: string;
  /** Country or state whose law applies. */
  law?: string;
  complaintsOfficer?: string;
}

export interface SiteField {
  id: string;
  name: string;
  text?: string;
  icon?: string;
  color?: string;
  specialties?: string[];
  needsLicence?: boolean;
  questions?: string[];
  disclaimer?: string;
  booking?: boolean;
  aiChat?: boolean;
  tools?: string;
}

export interface SiteSection {
  kind: string;
  title?: string;
  text?: string;
  picture?: string;
  button?: string;
  link?: string;
}

export interface SiteLink {
  name: string;
  link: string;
}

/** Only what works: switched on, and with the service that it needs. */
export interface SignInWays {
  password: boolean;
  google: boolean;
  emailCode: boolean;
  phone: boolean;
  /** Country codes such as +91; none: all. */
  phonePrefixes: string[];
  /** Whether anybody can create an account. */
  registration: boolean;
  /** Where they cannot: whether people who were invited to manage a tenant still can. */
  byInvitation: boolean;
}

/** What the website needs to know before anyone signs in. */
export interface Site {
  name: string;
  /** Such as "#1d4ed8"; null for the standard one. */
  color: string | null;
  /** A path of the API. */
  logo: string | null;
  logoHasName: boolean;
  headline: string;
  intro: string;
  design: { font: string; headingFont: string; corners: string; mode: string; homeLayout: string; picture: string | null };
  /** Only those that are switched on. */
  fields: SiteField[];
  /** Names of others that were shown before, by code. Missing for a moment during an update, when the API is still the old one. */
  fieldNames?: Record<string, string>;
  /** Those that prices can be in; the first one is the default. */
  currencies: Array<{ code: string; countries?: string[]; payoutMinimum?: number }>;
  /** Where customers can book from. None: everywhere. */
  countries: string[];
  /** Codes such as hi; the first one is the default. */
  languages: string[];
  sections: SiteSection[];
  menu: SiteLink[];
  footer: SiteLink[];
  company: Company;
  messaging: boolean;
  signIn: SignInWays;
  aiChat: boolean;
}

export const siteApi = {
  getSettings: () => api.get<Site>('/settings'),
};
