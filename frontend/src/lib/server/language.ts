import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import { chooseLanguage, LANGUAGE_COOKIE, LANGUAGE_HEADER } from '@/lib/i18n/choose';
import { SHIPPED } from '@/lib/i18n/shipped';
import { createT, SOURCE_LANGUAGE, type Dictionary } from '@/lib/i18n/translate';
import { getRawSite, getTexts } from './site';

/** The language of this visitor, and every text in it. */
export const getLanguage = cache(async () => {
  const [site, head, jar] = await Promise.all([getRawSite(), headers(), cookies()]);
  const offered = site?.languages ?? [SOURCE_LANGUAGE];
  const inAddress = head.get(LANGUAGE_HEADER);
  const language = chooseLanguage(offered, [inAddress, jar.get(LANGUAGE_COOKIE)?.value], head.get('accept-language'));
  const [shipped, own] = await Promise.all([SHIPPED[language]?.() ?? {}, site ? getTexts(language) : {}]);
  return { language, offered, dictionary: { ...shipped, ...own } as Dictionary, inAddress };
});

/** For the parts that the server draws; the others have useT(). */
export async function getT() {
  const { language, dictionary } = await getLanguage();
  return createT(language, dictionary);
}
