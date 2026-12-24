import type { SettingGroup } from '@/lib/api/types';

const AREAS = ['brand', 'pages', 'fields', 'legal'];

/** Everything that a site wrote itself and visitors read: names, sections, pages, legal texts. */
export function ownTexts(groups: SettingGroup[]): string[] {
  const found = new Set<string>();
  const add = (value: unknown) => typeof value === 'string' && /\p{L}/u.test(value) && found.add(value);
  for (const { area, settings } of groups) {
    if (!area || !AREAS.includes(area)) continue;
    for (const { type, value, columns = [] } of settings) {
      if (type === 'text' || type === 'long') add(value);
      if (type !== 'list' || !Array.isArray(value)) continue;
      for (const item of value) {
        for (const column of columns) {
          const cell = item[column.key];
          if (column.type === 'text' || column.type === 'long') add(cell);
          if (column.type === 'lines' && Array.isArray(cell)) cell.forEach(add);
        }
      }
    }
  }
  return [...found];
}

const MOST_BYTES = 60_000;

/** The API takes up to 100 KB at once, and a whole language is more. */
export function inParts(changes: Record<string, string | null>): Array<Record<string, string | null>> {
  const size = (value: unknown) => new Blob([JSON.stringify(value)]).size;
  const parts: Array<Record<string, string | null>> = [];
  let bytes = Infinity;
  for (const [key, text] of Object.entries(changes)) {
    const more = size([key, text]);
    if (bytes + more > MOST_BYTES) {
      parts.push({});
      bytes = 0;
    }
    parts[parts.length - 1][key] = text;
    bytes += more;
  }
  return parts;
}
