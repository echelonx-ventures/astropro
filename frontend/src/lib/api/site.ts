import { api } from './client';

export const siteApi = {
  /** What the website needs to know before anyone signs in. */
  getSettings: () => api.get<{ googleSignIn: boolean; aiChat: boolean }>('/settings'),
};
