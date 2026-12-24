import type { Column, Item } from '@/lib/api/types';
import { toSlug } from '@/lib/tenants';

/** "Real Estate" becomes REAL_ESTATE; in other scripts there may be nothing left of a name. */
export function toCode(name: string, taken: string[]): string {
  const base = toSlug(name).replace(/-/g, '_').toUpperCase().replace(/^[^A-Z]+/, '').slice(0, 34) || 'FIELD';
  let code = base;
  for (let n = 2; taken.includes(code); n++) code = `${base}_${n}`;
  return code;
}

export const newItem = (columns: Column[]): Item =>
  Object.fromEntries(columns.filter((column) => column.default !== undefined).map((column) => [column.key, column.default!]));

/** Without what was left empty. */
export const cleanList = (items: Item[]): Item[] =>
  items.map((item) =>
    Object.fromEntries(
      Object.entries(item)
        .map(([key, value]): [string, Item[string]] => [
          key,
          Array.isArray(value) ? value.map((line) => line.trim()).filter(Boolean) : typeof value === 'string' ? value.trim() : value,
        ])
        .filter(([, value]) => value !== '' && !(Array.isArray(value) && value.length === 0)),
    ),
  );

/** "Title | Text" for each line of a section. */
export const titledLines = (text: unknown) =>
  String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [title, ...rest] = line.split('|');
      return { title: title.trim(), text: rest.join('|').trim() };
    });
