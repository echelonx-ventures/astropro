import Link from 'next/link';
import { PublicPage } from '@/components/layout/legal-page';
import { OwnPage, ownPageMetadata } from '@/components/layout/own-page';

export const generateMetadata = () => ownPageMetadata('pricing', {
  title: 'Pricing',
  description: 'An account is free. You pay per appointment, at the price the consultant sets.',
});

export default function PricingPage() {
  return (
    <OwnPage slug="pricing">
      <PublicPage title="Pricing">
        <p className="lead">An account is free. You pay only for the appointments you book.</p>

        <h2>Appointments</h2>
        <ul>
          <li>Each consultant sets their own price and appointment length. Both are on their profile.</li>
          <li>You see the full price before you book. There is no subscription and no booking fee.</li>
          <li>Your bank may add its own fee or exchange rate if you pay in another currency.</li>
        </ul>
        <p>
          <Link href="/consultants">Compare consultants and prices</Link>
        </p>

        <h2>If you cancel</h2>
        <p>
          You get a full refund if you cancel before the deadline shown when you book, normally 24 hours before the start.
          See the <Link href="/refunds">cancellation and refund policy</Link>.
        </p>

        <h2>For consultants</h2>
        <p>
          Applying and being listed is free. We keep a commission on each paid appointment, and your Earnings page shows it
          for every payment. <Link href="/contact">Ask us</Link> for the current rate.
        </p>
      </PublicPage>
    </OwnPage>
  );
}
