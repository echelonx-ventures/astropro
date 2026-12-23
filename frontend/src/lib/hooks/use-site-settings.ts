import { useQuery } from '@tanstack/react-query';
import { siteApi } from '@/lib/api';

/** Undefined until loaded, and when loading failed: show nothing that depends on it. */
export function useSiteSettings() {
  return useQuery({ queryKey: ['site-settings'], queryFn: siteApi.getSettings }).data;
}
