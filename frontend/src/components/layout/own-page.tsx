import type { Metadata } from 'next';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getOwnPage } from '@/lib/server/site';
import { PublicPage } from './legal-page';

/** A page that the site has written itself, or else the standard one given as children. */
export async function OwnPage({ slug, children }: { slug: string; children?: React.ReactNode }) {
  const page = await getOwnPage(slug);
  if (!page) return <>{children}</>;
  return (
    <PublicPage title={page.title}>
      <Markdown remarkPlugins={[remarkGfm]}>{page.text}</Markdown>
    </PublicPage>
  );
}

export async function ownPageMetadata(slug: string, standard: Metadata = {}): Promise<Metadata> {
  const page = await getOwnPage(slug);
  return page ? { title: page.title } : standard;
}
