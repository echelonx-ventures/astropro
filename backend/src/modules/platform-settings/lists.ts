/** Settings whose value is a list of things, such as fields or menu entries. The pages to edit them are drawn from the columns. */
export interface Column {
  key: string;
  label: string;
  hint?: string;
  /**
   * lines: a text for each line. link: a page of this site or an address elsewhere.
   * code: made from the name once and then never changed, because data refers to it.
   * slug: part of a web address.
   */
  type: 'text' | 'long' | 'lines' | 'choice' | 'boolean' | 'color' | 'image' | 'link' | 'code' | 'slug';
  isRequired?: boolean;
  options?: string[];
  /** For a new entry. */
  default?: string | boolean;
}

export type Item = Record<string, string | boolean | string[]>;

export const IMAGE = /^\/users\/avatars\/[a-f0-9]{32}\.(png|jpg)$/;
export const COLOR = /^#[0-9a-f]{6}$/i;
/** Never javascript: or an address without its protocol. */
const LINK = /^(\/(?![/\\])[^\s\\]*|https:\/\/[^\s]+|mailto:[^\s]+|tel:[+\d][\d ()-]*)$/;

const MAX_ITEMS = 50;
const MAX_LINES = 50;
/** The API takes requests of up to 100 KB. */
const MAX_BYTES = 90_000;
const LONGEST: Partial<Record<Column['type'], number>> = { long: 20_000, link: 500 };

function columnProblem(column: Column, value: unknown): string | null {
  const { type, label, options } = column;
  if (value === undefined || value === '') return column.isRequired ? `${label} is missing` : null;
  if (type === 'boolean') return typeof value === 'boolean' ? null : `${label} must be on or off`;
  if (type === 'lines') {
    const isRight = Array.isArray(value) && value.length <= MAX_LINES && value.every((line) => typeof line === 'string' && line.trim() && line.length <= 300);
    return isRight ? null : `${label} can have up to ${MAX_LINES} lines of up to 300 characters`;
  }
  const longest = LONGEST[type] ?? 300;
  if (typeof value !== 'string' || !value.trim() || value.length > longest) return `${label} must be text of up to ${longest} characters`;
  if (type === 'choice') return options!.includes(value) ? null : `${label} must be one of: ${options!.join(', ')}`;
  if (type === 'color') return COLOR.test(value) ? null : `${label} must be a colour such as #1d4ed8`;
  if (type === 'image') return IMAGE.test(value) ? null : `${label} has to be uploaded`;
  if (type === 'link') return LINK.test(value) ? null : `${label} must be a page such as /pricing, or an address that starts with https://`;
  if (type === 'code') return /^[A-Z][A-Z0-9_]{0,39}$/.test(value) ? null : `${label} may have capital letters, digits and _`;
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
      if (column.type !== 'code' && column.type !== 'slug') continue;
      const id = `${column.key} ${item[column.key]}`;
      if (taken.has(id)) return `${at}${item[column.key]} is there twice`;
      taken.add(id);
    }
  }
  return null;
}

/** One line for the history: names, and what is switched off. */
export const listSummary = (value: unknown) =>
  (value as Item[]).map((item) => `${item.name || item.title || item.kind}${item.isOn === false ? ' (off)' : ''}`).join(', ') || '(empty)';
