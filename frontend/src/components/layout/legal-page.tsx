import Link from 'next/link';
import { LEGAL } from '@/lib/legal';
import { SiteFooter } from './site-footer';

/** Shared frame of the public text pages. */
export function PublicPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto max-w-3xl px-4 py-4">
          <Link href="/" className="text-lg font-semibold">
            {LEGAL.site}
          </Link>
        </div>
      </header>
      <article className="prose prose-slate mx-auto w-full max-w-3xl flex-1 px-4 py-10 dark:prose-invert">
        <h1>{title}</h1>
        {children}
      </article>
      <SiteFooter />
    </div>
  );
}

/** The terms, privacy and refund pages: the same frame, with a date. */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <PublicPage title={title}>
      <p>Last updated: {LEGAL.updated}</p>
      {children}
    </PublicPage>
  );
}

export function EmailLink() {
  return <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;
}

/** Who to write to, on every legal page. */
export function LegalContact() {
  return (
    <>
      <h2 id="contact">Contact and complaints</h2>
      <p>
        {LEGAL.company}
        <br />
        {LEGAL.address}
        <br />
        <EmailLink />
      </p>
      {LEGAL.complaintsOfficer && <p>Complaints (grievance) officer: {LEGAL.complaintsOfficer}</p>}
      <p>
        We confirm that we received a complaint within 48 hours, and answer it within one month. If you are not
        satisfied, you can still go to the consumer or data protection authority where you live.
      </p>
    </>
  );
}
