import type { SiteField } from '@/lib/api/site';
import { humanize } from '@/lib/utils/format';
import { useSiteSettings } from './use-site-settings';

const NONE: SiteField[] = [];

/** The fields of this site, and how to call one of a booking or profile. */
export function useFields() {
  const fields = useSiteSettings()?.fields ?? NONE;
  const find = (id: string) => fields.find((field) => field.id === id);
  // One that is switched off by now, or belongs to another site.
  return { fields, find, nameOf: (id: string) => find(id)?.name ?? humanize(id) };
}
