import type { Area, Level, TenantListItem } from '@/lib/api/tenants';

export const LEVEL_NAMES: Record<Level, string> = {
  HIDDEN: 'Hidden',
  VIEW: 'View',
  PROPOSE: 'Propose changes',
  CHANGE: 'Change',
};
export const levelName = (level: Level, area: Pick<Area, 'isForWholeTenant'>) =>
  area.isForWholeTenant ? (level === 'HIDDEN' ? 'No' : 'Yes') : LEVEL_NAMES[level];

const ORDER: Level[] = ['HIDDEN', 'VIEW', 'PROPOSE', 'CHANGE'];
export const isAtLeast = (level: Level, wanted: Level) => ORDER.indexOf(level) >= ORDER.indexOf(wanted);

/** Every tenant after the one above it, with how deep it is. */
export function asTree(items: TenantListItem[]): Array<TenantListItem & { depth: number }> {
  const below = new Map<string | null, TenantListItem[]>();
  for (const item of items) below.set(item.parentId, [...(below.get(item.parentId) ?? []), item]);
  const walk = (parentId: string | null, depth: number): Array<TenantListItem & { depth: number }> =>
    (below.get(parentId) ?? [])
      .sort((a, b) => a.name.localeCompare(b.name))
      .flatMap((item) => [{ ...item, depth }, ...walk(item.id, depth + 1)]);
  return walk(null, 0);
}

const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
export const countryName = (code: string) => names.of(code) ?? code;

const languages = new Intl.DisplayNames(['en'], { type: 'language' });
export const languageName = (code: string) => languages.of(code) ?? code;

const NOT_COUNTRIES = new Set(['EU', 'EZ', 'UN', 'QO', 'ZZ', 'XA', 'XB']);
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
/** Codes that were given up have the name of their successor, so only the first of each name is kept. */
export const COUNTRIES = LETTERS.flatMap((a) => LETTERS.map((b) => a + b))
  .filter((code) => names.of(code) && !NOT_COUNTRIES.has(code) && Intl.getCanonicalLocales(`und-${code}`)[0] === `und-${code}`)
  .map((code) => ({ code, name: countryName(code) }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** "My Brand!" becomes "my-brand". */
export const toSlug = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');
