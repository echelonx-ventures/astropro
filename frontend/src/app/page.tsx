import { Hero } from '@/components/home/hero';
import { Section } from '@/components/home/section';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { getSite } from '@/lib/server/site';

export default async function HomePage() {
  const site = await getSite();
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <div className="flex-1">
        {site && <Hero site={site} />}
        {site?.sections.map((section, index) => <Section key={index} section={section} fields={site.fields} index={index} />)}
      </div>
      <SiteFooter />
    </div>
  );
}
