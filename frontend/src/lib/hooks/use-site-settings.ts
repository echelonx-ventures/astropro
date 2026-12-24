import { useQuery } from '@tanstack/react-query';
import { siteApi } from '@/lib/api';

export const siteSettingsQuery = { queryKey: ['site-settings'], queryFn: siteApi.getSettings };

/** Undefined until loaded, and when loading failed: show nothing that depends on it. */
export function useSiteSettings() {
  return useQuery(siteSettingsQuery).data;
}
