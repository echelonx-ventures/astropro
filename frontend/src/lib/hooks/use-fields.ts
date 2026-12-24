import type { SiteField } from '@/lib/api/site';
import { humanize } from '@/lib/utils/format';
import { useSiteSettings } from './use-site-settings';

const NONE: SiteField[] = [];

/** The fields of this site, and how to call one of a booking or profile. */
export function useFields() {
  const site = useSiteSettings();
  const fields = site?.fields ?? NONE;
  const find = (id: string) => fields.find((field) => field.id === id);
  // One that is switched off or removed by now can still belong to an old booking.
  return { fields, find, nameOf: (id: string) => find(id)?.name ?? site?.fieldNames?.[id] ?? humanize(id) };
}
