import { describeMessageKey, isMessageKey, messageProblem } from '../messages/catalog';
import { LANGUAGES, languageName } from '../../common/languages';

/** By language and key: a text, or null for the one that comes with the website. */
export type Texts = Record<string, Record<string, string | null>>;

const LONGEST_KEY = 300;
const LONGEST_TEXT = 60_000;
/** A website has about a thousand texts; the rest is for what tenants write themselves. */
export const MOST_TEXTS = 5_000;

/** {name} is filled in later, and <1>…</1> is a link or bold: a translation without them would lose something. */
const parts = (text: string) => (text.match(/\{\w+\}|<\/?\d>/g) ?? []).sort().join(' ');
/** The key of a long text says nothing about what is in it. */
const isFingerprint = (key: string) => /^#[0-9a-z]+-\d+$/.test(key);

/** What is wrong with the texts, or null. */
export function textsProblem(texts: unknown): string | null {
  if (typeof texts !== 'object' || texts === null || Array.isArray(texts)) return 'The texts are not readable';
  for (const [language, changes] of Object.entries(texts)) {
    if (!LANGUAGES.includes(language)) return `Not a language: ${language.slice(0, 20)}`;
    if (typeof changes !== 'object' || changes === null || Array.isArray(changes)) return 'The texts are not readable';
    if (Object.keys(changes).length > MOST_TEXTS) return `At most ${MOST_TEXTS} texts are possible`;
    for (const [key, text] of Object.entries(changes)) {
      const at = `${languageName(language)}, "${key.slice(0, 60)}"`;
      if (!key.trim() || key.length > LONGEST_KEY) return `${at}: this original cannot be translated`;
      if (text === null) continue;
      if (typeof text !== 'string' || !text.trim() || text.length > LONGEST_TEXT) return `${at} must be text of up to ${LONGEST_TEXT} characters`;
      if (isMessageKey(key)) {
        const problem = messageProblem(key, text);
        if (problem) return `${languageName(language)}, ${problem}`;
        continue;
      }
      if (!isFingerprint(key) && parts(key) !== parts(text)) return `${at} has to keep ${parts(key) || 'the text without {…} and <…>'}`;
    }
  }
  return null;
}

/** For the history: the texts themselves while they are few and short. */
export function textsForLog(texts: Texts): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(texts).map(([language, changes]) => {
      const entries = Object.entries(changes);
      const isShort = entries.length <= 5 && entries.every(([key, text]) => !isFingerprint(key) && (text ?? '').length <= 200);
      const line = entries.map(([key, text]) => `${isMessageKey(key) ? describeMessageKey(key) : `"${key}"`}: ${text === null ? 'removed' : `"${text}"`}`).join(', ');
      return [`Texts in ${languageName(language)}`, isShort ? line : `${entries.length} changed`];
    }),
  );
}
