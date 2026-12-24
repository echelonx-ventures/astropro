import Link from 'next/link';
import { Button } from '@/components/ui/button';
import type { Site } from '@/lib/api/site';
import { API_URL } from '@/lib/api-url';
import { cn } from '@/lib/utils/cn';
import { getT } from '@/lib/server/language';

/** The top of the home page, in the layout that the site has chosen. */
export async function Hero({ site }: { site: Site }) {
  const t = await getT();
  const { homeLayout, picture } = site.design;
  const isBeside = homeLayout === 'picture_beside' && picture;
  const isBehind = homeLayout === 'picture_behind' && picture;
  const isCentred = homeLayout === 'centred' || homeLayout === 'picture_behind';
  // eslint-disable-next-line @next/next/no-img-element
  const image = (className: string) => <img src={API_URL + picture} alt="" className={className} />;

  return (
    <section className={cn('relative', isBehind && 'text-white')}>
      {isBehind && (
        <>
          {image('absolute inset-0 h-full w-full object-cover')}
          {/* Dark enough to read white text on any picture. */}
          <div className="absolute inset-0 bg-black/65" />
        </>
      )}
      <div className={cn('relative mx-auto max-w-6xl px-4 py-16 sm:py-24', isBeside && 'grid items-center gap-10 md:grid-cols-2')}>
        <div className={cn('flex flex-col gap-6', isCentred && 'items-center text-center')}>
          <h1 className="max-w-3xl break-words text-4xl font-bold tracking-tight sm:text-5xl">{site.headline}</h1>
          <p className={cn('max-w-xl', !isBehind && 'text-muted-foreground')}>{site.intro}</p>
          <div className={cn('flex flex-wrap gap-3', isCentred && 'justify-center')}>
            <Button asChild size="lg" className={cn(isBehind && 'border border-white/60')}>
              <Link href="/consultants">{t('Find a consultant')}</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="text-foreground">
              <Link href="/register">{t('Create an account')}</Link>
            </Button>
          </div>
        </div>
        {isBeside && image('max-h-96 w-full rounded-lg object-cover')}
      </div>
    </section>
  );
}
