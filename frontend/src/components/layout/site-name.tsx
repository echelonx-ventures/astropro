'use client';

import { API_URL } from '@/lib/api-url';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';

/** The logo, the name, or both, as the site has chosen. */
export function SiteName() {
  const site = useSiteSettings();
  if (!site) return null;
  const { name, logo, logoHasName } = site;
  return (
    <span className="flex min-w-0 items-center gap-2">
      {logo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={API_URL + logo} alt={logoHasName ? name : ''} className="h-8 w-auto max-w-40 object-contain" />
      )}
      {!(logo && logoHasName) && <span className="truncate">{name}</span>}
    </span>
  );
}
