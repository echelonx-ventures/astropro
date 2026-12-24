import { isCountry } from '../../common/countries';

/** Settings whose value is a list of things, such as fields or menu entries. The pages to edit them are drawn from the columns. */
export interface Column {
  key: string;
  label: string;
  hint?: string;
  /**
   * lines: a text for each line. link: a page of this site or an address elsewhere.
   * code: made from the name once and then never changed, because data refers to it.
   * field: the code of a field of the tenant. slug: part of a web address. currency, language, countries: official codes; none can be in two entries.
   */
  type: 'text' | 'long' | 'lines' | 'choice' | 'boolean' | 'color' | 'image' | 'link' | 'code' | 'slug' | 'number' | 'currency' | 'language' | 'countries' | 'field';
  isRequired?: boolean;
  options?: string[];
  /** How to call the options, where they are codes that the website does not know. */
  optionNames?: string[];
  /** For numbers. */
  max?: number;
  /** For a new entry. */
  default?: string | boolean;
}

export type Item = Record<string, string | boolean | number | string[]>;

/** What an entry that does not say otherwise is. */
export const isOn = (item: { isOn?: unknown }) => item.isOn !== false;

export const IMAGE = /^\/users\/avatars\/[a-f0-9]{32}\.(png|jpg)$/;
export const COLOR = /^#[0-9a-f]{6}$/i;
/** Never javascript: or an address without its protocol. */
const LINK = /^(\/(?![/\\])[^\s\\]*|https:\/\/[^\s]+|mailto:[^\s]+|tel:[+\d][\d ()-]*)$/;

const MAX_ITEMS = 50;
const MAX_LINES = 50;
/** The API takes requests of up to 100 KB. */
const MAX_BYTES = 90_000;
const UNIQUE = new Set<Column['type']>(['code', 'slug', 'currency', 'language', 'countries', 'field']);
const LONGEST: Partial<Record<Column['type'], number>> = { long: 20_000, link: 500 };

function columnProblem(column: Column, value: unknown): string | null {
  const { type, label, options } = column;
  if (value === undefined || value === '') return column.isRequired ? `${label} is missing` : null;
  if (type === 'boolean') return typeof value === 'boolean' ? null : `${label} must be on or off`;
  if (type === 'number') {
    const { max = 1_000_000 } = column;
    return typeof value === 'number' && value >= 0 && value <= max && Number.isInteger(Math.round(value * 1e8) / 1e6)
      ? null
      : `${label} must be a number from 0 to ${max}, with up to 2 decimals`;
  }
  if (type === 'countries') {
    return Array.isArray(value) && value.length <= 300 && value.every((code) => typeof code === 'string' && isCountry(code))
      ? null
      : `${label} must be two-letter country codes`;
  }
  if (type === 'lines') {
    const isRight = Array.isArray(value) && value.length <= MAX_LINES && value.every((line) => typeof line === 'string' && line.trim() && line.length <= 300);
    return isRight ? null : `${label} can have up to ${MAX_LINES} lines of up to 300 characters`;
  }
  const longest = LONGEST[type] ?? 300;
  if (typeof value !== 'string' || !value.trim() || value.length > longest) return `${label} must be text of up to ${longest} characters`;
  if (type === 'currency' || type === 'language') return options!.includes(value) ? null : `${label} cannot be ${value}`;
  if (type === 'choice') return options!.includes(value) ? null : `${label} must be one of: ${options!.join(', ')}`;
  if (type === 'color') return COLOR.test(value) ? null : `${label} must be a colour such as #1d4ed8`;
  if (type === 'image') return IMAGE.test(value) ? null : `${label} has to be uploaded`;
  if (type === 'link') return LINK.test(value) ? null : `${label} must be a page such as /pricing, or an address that starts with https://`;
  if (type === 'code' || type === 'field') return /^[A-Z][A-Z0-9_]{0,39}$/.test(value) ? null : `${label} may have capital letters, digits and _`;
  if (type === 'slug') return /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/.test(value) ? null : `${label} may have small letters, digits and hyphens`;
  return null;
}

/** What is wrong with the list, or null. */
export function listProblem(label: string, columns: Column[], value: unknown): string | null {
  if (!Array.isArray(value) || value.length > MAX_ITEMS) return `${label} can have up to ${MAX_ITEMS} entries`;
  if (Buffer.byteLength(JSON.stringify(value)) > MAX_BYTES) return `${label}: all texts together are too long`;
  const taken = new Set<string>();
  for (const [index, item] of value.entries()) {
    const at = `${label}, entry ${index + 1}: `;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return `${at}not readable`;
    if (Object.keys(item).some((key) => !columns.some((column) => column.key === key))) return `${at}has something that does not belong there`;
    for (const column of columns) {
      const problem = columnProblem(column, item[column.key]);
      if (problem) return at + problem;
      if (!UNIQUE.has(column.type)) continue;
      for (const code of [item[column.key] ?? []].flat()) {
        const id = `${column.key} ${code}`;
        if (taken.has(id)) return `${at}${code} is there twice`;
        taken.add(id);
      }
    }
  }
  return null;
}

/** One line for the history: names, what is switched off, and amounts and countries. */
export const listSummary = (value: unknown, columns: Column[] = []) =>
  (value as Item[])
    .map((item) => {
      const details = columns
        .filter(({ key, type }) => (type === 'number' || type === 'countries') && item[key] !== undefined && String(item[key]) !== '')
        .map(({ key, label }) => `${label.toLowerCase()} ${[item[key]].flat().join(' ')}`);
      if (item.isOn === false) details.unshift('off');
      return `${item.name || item.title || item.kind || item.code || item.field}${details.length ? ` (${details.join(', ')})` : ''}`;
    })
    .join(', ') || '(empty)';
