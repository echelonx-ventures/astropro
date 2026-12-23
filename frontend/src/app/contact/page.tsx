import type { Metadata } from 'next';
import { ContactForm } from '@/components/contact-form';
import { EmailLink, PublicPage } from '@/components/layout/legal-page';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Send us a question, a problem or a complaint.',
};

export default function ContactPage() {
  return (
    <PublicPage title="Contact us">
      <p>
        Write to us here or at <EmailLink />. If it is about an appointment, please add your booking reference.
      </p>
      <div className="not-prose">
        <ContactForm />
      </div>
    </PublicPage>
  );
}
