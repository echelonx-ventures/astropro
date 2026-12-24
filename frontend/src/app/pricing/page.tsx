import Link from 'next/link';
import { PublicPage } from '@/components/layout/legal-page';
import { OwnPage, ownPageMetadata } from '@/components/layout/own-page';
import { mark } from '@/lib/i18n/translate';
import { getT } from '@/lib/server/language';

export const generateMetadata = () => ownPageMetadata('pricing', {
  title: mark('Pricing'),
  description: mark('An account is free. You pay per appointment, at the price the consultant sets.'),
});

export default async function PricingPage() {
  const t = await getT();
  return (
    <OwnPage slug="pricing">
      <PublicPage title={t('Pricing')}>
        <p className="lead">{t('An account is free. You pay only for the appointments you book.')}</p>

        <h2>{t('Appointments')}</h2>
        <ul>
          <li>{t('Each consultant sets their own price and appointment length. Both are on their profile.')}</li>
          <li>{t('You see the full price before you book. There is no subscription and no booking fee.')}</li>
          <li>{t('Your bank may add its own fee or exchange rate if you pay in another currency.')}</li>
        </ul>
        <p>
          <Link href="/consultants">{t('Compare consultants and prices')}</Link>
        </p>

        <h2>{t('If you cancel')}</h2>
        <p>
          {t.rich('You get a full refund if you cancel before the deadline shown when you book, normally 24 hours before the start. See the <1>cancellation and refund policy</1>.', [<Link href="/refunds" />])}
        </p>

        <h2>{t('For consultants')}</h2>
        <p>
          {t.rich('Applying and being listed is free. We keep a commission on each paid appointment, and your Earnings page shows it for every payment. <1>Ask us</1> for the current rate.', [<Link href="/contact" />])}
        </p>
      </PublicPage>
    </OwnPage>
  );
}
