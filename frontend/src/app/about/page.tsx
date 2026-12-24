import Link from 'next/link';
import { PublicPage } from '@/components/layout/legal-page';
import { OwnPage, ownPageMetadata } from '@/components/layout/own-page';
import { getSite } from '@/lib/server/site';
import { mark } from '@/lib/i18n/translate';
import { getT } from '@/lib/server/language';

export const generateMetadata = async () => ownPageMetadata('about', { title: mark('About'), description: (await getSite())?.intro });

export default async function AboutPage() {
  const t = await getT();
  const topics = (await getSite())?.fields.map(({ name }) => name.toLowerCase());
  return (
    <OwnPage slug="about">
      <PublicPage title={t('About us')}>
        <p className="lead">{topics?.length ? t('We bring people together with consultants for {topics} questions.', { topics: new Intl.ListFormat(t.language, { type: 'conjunction' }).format(topics) }) : t('We bring people together with consultants.')}</p>
        <p>
          {t('You choose a consultant, book a time that suits you, pay online and meet by video. Messages and documents stay in the same place.')}
        </p>
        <h2>{t('Who the consultants are')}</h2>
        <p>
          {t.rich('They are independent, and set their own prices and hours. Before one is listed, we review the identity documents and licence details they send us. That is not a guarantee of quality; the <1>terms</1> say what it does and does not cover.', [<Link href="/terms" />])}
        </p>
        <p>
          {t.rich('<1>Browse consultants</1>, or <2>write to us</2>.', [<Link href="/consultants" />, <Link href="/contact" />])}
        </p>
      </PublicPage>
    </OwnPage>
  );
}
