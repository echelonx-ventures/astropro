import { cloneElement, createElement, Fragment, type ReactElement, type ReactNode } from 'react';

/** The language that the texts in the code are written in: they are their own keys. */
export const SOURCE_LANGUAGE = 'en';

/** Original text (or its fingerprint) and what to show for it. */
export type Dictionary = Record<string, string>;
type Values = Record<string, unknown>;

export interface T {
  (source: string, values?: Values): string;
  /** With <1>…</1> for the first of the parts, which is a link, bold text or similar. */
  rich: (source: string, parts: ReactElement[], values?: Values) => ReactNode;
  /** A finished text of the server, such as an error or a notification. */
  message: (text: string) => string;
  language: string;
}

const LONGEST_KEY = 300;

/** Long texts, such as whole pages, are found by a fingerprint. The API knows this form too (texts.ts). */
export function textKey(source: string): string {
  if (source.length <= LONGEST_KEY) return source;
  // FNV-1a, twice with different starts
  const hash = (start: number) => {
    let value = start;
    for (let i = 0; i < source.length; i++) value = Math.imul(value ^ source.charCodeAt(i), 16777619);
    return (value >>> 0).toString(36);
  };
  return `#${hash(2166136261)}${hash(84696351)}-${source.length}`;
}

/** Marks a text outside a component. Where it is shown, it still has to go through t(). */
export const mark = <Text extends string>(text: Text): Text => text;

const fill = (text: string, values?: Values) => (values ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name] ?? '') : whole)) : text);

const patterns = new WeakMap<Dictionary, Array<{ test: RegExp; names: string[]; to: string }>>();

/** "Up to {max} files" as an expression that finds "Up to 5 files". */
function patternsOf(dictionary: Dictionary) {
  let known = patterns.get(dictionary);
  if (!known) {
    known = Object.entries(dictionary)
      .filter(([key]) => /\{\w+\}/.test(key) && !/<\d>/.test(key))
      // Those that say most first: "{name} cancelled" would also find others.
      .sort(([a], [b]) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length)
      .map(([key, to]) => ({
        names: [...key.matchAll(/\{(\w+)\}/g)].map((match) => match[1]),
        test: new RegExp(
          `^${key
            .split(/\{\w+\}/)
            .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .join('([\\s\\S]+?)')}$`,
        ),
        to,
      }));
    patterns.set(dictionary, known);
  }
  return known;
}

export function createT(language: string, dictionary: Dictionary): T {
  const find = (source: string) => (source && Object.hasOwn(dictionary, textKey(source)) ? dictionary[textKey(source)] : source);
  const t = ((source, values) => fill(find(source), values)) as T;
  t.language = language;
  t.rich = (source, parts, values) => {
    const pieces = find(source).split(/(<\d>[\s\S]*?<\/\d>)/);
    return createElement(
      Fragment,
      null,
      ...pieces.map((piece, index) => {
        const match = /^<(\d)>([\s\S]*)<\/\d>$/.exec(piece);
        const part = match && parts[Number(match[1]) - 1];
        if (!match || !part) return fill(piece, values);
        return match[2] ? cloneElement(part, { key: index }, fill(match[2], values)) : cloneElement(part, { key: index });
      }),
    );
  };
  /** A status comes in small letters: "cancelled". */
  const word = (text: string) => {
    const upper = text.charAt(0).toUpperCase() + text.slice(1);
    return find(text) !== text ? find(text) : find(upper) !== upper ? find(upper) : text;
  };
  t.message = (text) => {
    const found = find(text);
    if (found !== text) return found;
    for (const { test, names, to } of patternsOf(dictionary)) {
      const match = test.exec(text);
      // What was filled in can be a text of its own, such as the name of a field.
      if (match) return fill(to, Object.fromEntries(names.map((name, index) => [name, word(match[index + 1])])));
    }
    return text;
  };
  return t;
}
