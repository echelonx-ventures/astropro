import { request as httpRequest } from 'http';
import { request as httpsRequest } from 'https';
import { cache } from 'react';
import { headers } from 'next/headers';
import type { Site } from '@/lib/api/site';
import { API_URL } from '@/lib/api-url';
import { SOURCE_LANGUAGE, type Dictionary } from '@/lib/i18n/translate';
import { translateSite } from '@/lib/i18n/translate-site';
import { getT } from './language';

/**
 * Where the server of the website reaches the API. In production the two are
 * neighbours (docker-compose.prod.yml), as API_URL is only a path there.
 */
const INTERNAL_URL = process.env.API_INTERNAL_URL || (API_URL.startsWith('/') ? 'http://localhost:3001/api/v1' : API_URL);
const KEEP_MS = 5_000;
const KEEP_AT_MOST = 1_000;

const kept = new Map<string, { until: number; answer: Promise<unknown> }>();

/** The API knows the tenant by the Host header, which fetch() does not let us set. */
function ask(path: string, host: string): Promise<unknown> {
  return new Promise((resolve) => {
    const url = new URL(INTERNAL_URL + path);
    const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
    const request = send(url, { headers: { host }, timeout: 3_000 }, (response) => {
      const parts: Buffer[] = [];
      response.on('data', (part: Buffer) => parts.push(part));
      response.on('error', () => resolve(null));
      response.on('end', () => {
        try {
          resolve(response.statusCode === 200 ? JSON.parse(Buffer.concat(parts).toString()).data : null);
        } catch {
          resolve(null);
        }
      });
    });
    request.on('timeout', () => request.destroy());
    request.on('error', () => resolve(null));
    request.end();
  });
}

/** Many pages ask the same, so an answer counts for some seconds. A failure is not kept. */
async function askOnce(path: string): Promise<unknown> {
  const host = (await headers()).get('host') ?? '';
  const key = `${host} ${path}`;
  const now = Date.now();
  const known = kept.get(key);
  if (known && known.until > now) return known.answer;
  if (kept.size >= KEEP_AT_MOST) kept.clear();
  const answer = ask(path, host);
  kept.set(key, { until: now + KEEP_MS, answer });
  void answer.then((value) => value ?? kept.delete(key));
  return answer;
}

/** The site at the address of this visitor; null when there is none, or when the API does not answer. */
export const getRawSite = cache(async () => (await askOnce('/settings')) as Site | null);

/** The same with its texts in the language of the visitor. */
export const getSite = cache(async () => {
  const site = await getRawSite();
  return site && translateSite(site, await getT());
});

/** What the site says in its own words. */
export const getTexts = async (language: string) => ((await askOnce(`/settings/texts/${encodeURIComponent(language)}`)) ?? {}) as Dictionary;

/** isOriginal: not in the language of the visitor. */
export const getLegalText = cache(async (page: 'terms' | 'privacy' | 'refunds') => {
  const legal = (await askOnce(`/settings/legal/${page}`)) as { text: string | null; version: string } | null;
  const t = await getT();
  const text = legal?.text ? t(legal.text) : null;
  return legal && { ...legal, text, isOriginal: t.language !== SOURCE_LANGUAGE && text === legal.text };
});

/** null: the site has not written this page. */
export const getOwnPage = cache(async (slug: string) => {
  const page = (await askOnce(`/settings/pages/${encodeURIComponent(slug)}`)) as { title: string; text: string } | null;
  const t = await getT();
  return page && { title: t(page.title), text: t(page.text) };
});
