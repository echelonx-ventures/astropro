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
  company: Company;
  messaging: boolean;
  googleSignIn: boolean;
  aiChat: boolean;
}

export const siteApi = {
  getSettings: () => api.get<Site>('/settings'),
};
