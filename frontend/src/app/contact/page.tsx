import type { Metadata } from 'next';
import { ContactForm } from '@/components/contact-form';
import { EmailLink, PublicPage } from '@/components/layout/legal-page';
import { getT } from '@/lib/server/language';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t('Contact'),
    description: t('Send us a question, a problem or a complaint.'),
  };
}

export default async function ContactPage() {
  const t = await getT();
  return (
    <PublicPage title={t('Contact us')}>
      <p>
        {t.rich('Write to us here or at <1></1>. If it is about an appointment, please add your booking reference.', [<EmailLink />])}
      </p>
      <div className="not-prose">
        <ContactForm />
      </div>
    </PublicPage>
  );
}
