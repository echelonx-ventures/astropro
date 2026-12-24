import Link from 'next/link';
import { SiteHeader } from '@/components/layout/site-header';
import { getT } from '@/lib/server/language';

export default async function NotFound() {
  const t = await getT();
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <div className="m-auto max-w-md px-4 text-center">
        <h1 className="text-4xl font-bold text-foreground mb-2">404</h1>
        <h2 className="text-xl font-semibold text-foreground mb-4">{t('Page not found')}</h2>
        <p className="text-muted-foreground mb-6">
          {t("The page you're looking for doesn't exist or has been moved.")}
        </p>
        <Link
          href="/"
          className="inline-block px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
        >
          {t('Go home')}
        </Link>
      </div>
    </div>
  );
}