import Link from 'next/link';
import { PublicPage } from '@/components/layout/legal-page';
import { OwnPage, ownPageMetadata } from '@/components/layout/own-page';
import { getSite } from '@/lib/server/site';

const LIST = new Intl.ListFormat('en', { type: 'conjunction' });

export const generateMetadata = async () => ownPageMetadata('about', { title: 'About', description: (await getSite())?.intro });

export default async function AboutPage() {
  const topics = (await getSite())?.fields.map(({ name }) => name.toLowerCase());
  return (
    <OwnPage slug="about">
      <PublicPage title="About us">
        <p className="lead">We bring people together with {topics?.length ? `consultants for ${LIST.format(topics)} questions` : 'consultants'}.</p>
        <p>
          You choose a consultant, book a time that suits you, pay online and meet by video. Messages and documents stay in
          the same place.
        </p>
        <h2>Who the consultants are</h2>
        <p>
          They are independent, and set their own prices and hours. Before one is listed, we review the identity documents
          and licence details they send us. That is not a guarantee of quality; the <Link href="/terms">terms</Link> say what
          it does and does not cover.
        </p>
        <p>
          <Link href="/consultants">Browse consultants</Link>, or <Link href="/contact">write to us</Link>.
        </p>
      </PublicPage>
    </OwnPage>
  );
}
