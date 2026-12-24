import { notFound } from 'next/navigation';
import { getSite } from '@/lib/server/site';

/** Only where a field of the site has these tools. */
export default async function AstrologyLayout({ children }: { children: React.ReactNode }) {
  const site = await getSite();
  if (site && !site.fields.some(({ tools }) => tools === 'astrology')) notFound();
  return children;
}
