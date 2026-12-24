import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { PATH_HEADER } from '@/lib/i18n/choose';
import { getLanguage } from './language';

/** Tells search engines the address of this page in every language of the site. */
export async function languageLinks(): Promise<Metadata> {
  const { offered, inAddress } = await getLanguage();
  const head = await headers();
  const path = head.get(PATH_HEADER);
  const host = head.get('host');
  if (!path || !host || (offered.length < 2 && !inAddress)) return {};
  const base = `${(head.get('x-forwarded-proto') ?? 'http').split(',')[0]}://${host}`;
  const at = (language: string | null) => base + (language ? `/${language}${path === '/' ? '' : path}` : path);
  return {
    alternates: {
      // A language that is not offered shows the page as it is without one.
      canonical: at(inAddress && offered.includes(inAddress) ? inAddress : null),
      languages: { ...Object.fromEntries(offered.map((language) => [language, at(language)])), 'x-default': at(null) },
    },
  };
}
