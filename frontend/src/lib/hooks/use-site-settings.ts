import { useQuery } from '@tanstack/react-query';
import { siteApi } from '@/lib/api';

export const siteSettingsQuery = { queryKey: ['site-settings'], queryFn: siteApi.getSettings };

/** The layout has it from the server already. Undefined only when that failed: show nothing that depends on it. */
export function useSiteSettings() {
  return useQuery(siteSettingsQuery).data;
}
