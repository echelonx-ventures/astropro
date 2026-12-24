import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { siteApi } from '@/lib/api';
import { translateSite } from '@/lib/i18n/translate-site';
import { useT } from '@/lib/i18n/use-t';

export const siteSettingsQuery = { queryKey: ['site-settings'], queryFn: siteApi.getSettings };

/** The layout has it from the server already. Undefined only when that failed: show nothing that depends on it. */
export function useSiteSettings() {
  const t = useT();
  const { data } = useQuery(siteSettingsQuery);
  return useMemo(() => data && translateSite(data, t), [data, t]);
}
