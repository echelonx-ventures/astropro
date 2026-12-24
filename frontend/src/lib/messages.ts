import type { MessagePart } from '@/lib/api/tenants';

type Texts = Record<string, string>;

/** What has to be saved: null goes back to the inherited text. */
export const changedTexts = (draft: Texts, own: Texts): Record<string, string | null> =>
  Object.fromEntries(
    Object.entries(draft)
      .filter(([key, text]) => text.trim() !== (own[key] ?? ''))
      .map(([key, text]) => [key, text.trim() || null]),
  );

/** The texts of a preview. A text that was emptied counts as the inherited one, though the own one is still saved. */
export const wordingOf = (parts: MessagePart[], draft: Texts, { platform }: { platform: Texts }): Texts =>
  Object.fromEntries(
    parts
      .filter(({ key }) => draft[key] !== undefined)
      .map(({ part, key, shipped, source }) => [key, draft[key].trim() || platform[key] || (part === 'sms' ? '' : shipped || source)])
      .filter(([, text]) => text),
  );
