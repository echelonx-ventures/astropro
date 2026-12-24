import { request as httpRequest } from 'http';
import { request as httpsRequest } from 'https';
import { cache } from 'react';
import { headers } from 'next/headers';
import type { Site } from '@/lib/api/site';
import { API_URL } from '@/lib/api-url';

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
export const getSite = cache(async () => (await askOnce('/settings')) as Site | null);

export const getLegalText = cache(
  async (page: 'terms' | 'privacy' | 'refunds') => (await askOnce(`/settings/legal/${page}`)) as { text: string | null; version: string } | null,
);

/** null: the site has not written this page. */
export const getOwnPage = cache(async (slug: string) => (await askOnce(`/settings/pages/${encodeURIComponent(slug)}`)) as { title: string; text: string } | null);
