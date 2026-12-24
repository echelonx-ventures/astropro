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
  sections: SiteSection[];
  menu: SiteLink[];
  footer: SiteLink[];
  company: Company;
  messaging: boolean;
  googleSignIn: boolean;
  aiChat: boolean;
}

export const siteApi = {
  getSettings: () => api.get<Site>('/settings'),
};
