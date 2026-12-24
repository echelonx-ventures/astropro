import type { Dictionary } from './translate';

/** Translations that come with the website: src/messages. A site can have others, or its own words. */
export const SHIPPED: Record<string, () => Promise<Dictionary>> = {
  hi: () => import('@/messages/hi.json').then((file) => file.default),
};

/** Every text of the website in the language of the code. Each translation has them all (languages.test.ts). */
export const websiteTexts = async () => Object.keys(await SHIPPED.hi());
