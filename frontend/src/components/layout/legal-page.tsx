import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Company } from '@/lib/api/site';
import { getLegalText, getRawSite } from '@/lib/server/site';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';
import { getT } from '@/lib/server/language';
import { SOURCE_LANGUAGE } from '@/lib/i18n/translate';

/** Shared frame of the public text pages. */
export function PublicPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <article className="prose prose-slate mx-auto w-full max-w-3xl flex-1 px-4 py-10 dark:prose-invert">
        <h1>{title}</h1>
        {children}
      </article>
      <SiteFooter />
    </div>
  );
}

/** The company behind this site. What is not filled in yet stands out, instead of leaving a gap. */
export async function getCompany(): Promise<Required<Company> & { site: string; topics: string; hasAstrology: boolean }> {
  // The standard texts are not translated, so what is put into them is not either.
  const site = await getRawSite();
  const { legalName, address, phone, contactEmail, law, complaintsOfficer } = site?.company ?? {};
  return {
    site: site?.name || '[name]',
    /** "legal and medical", for the standard texts. */
    topics: new Intl.ListFormat(SOURCE_LANGUAGE, { type: 'conjunction' }).format((site?.fields ?? []).map(({ name }) => name.toLowerCase())),
    hasAstrology: Boolean(site?.fields.some(({ tools }) => tools === 'astrology')),
    legalName: legalName || '[registered business name]',
    address: address || '[registered address]',
    contactEmail: contactEmail || '[contact email]',
    law: law || '[country]',
    phone: phone || '',
    complaintsOfficer: complaintsOfficer || '',
  };
}

/** The terms, privacy and refund pages: the site's own text, or else the standard one given as children. */
export async function LegalPage({ page, title, children }: { page: 'terms' | 'privacy' | 'refunds'; title: string; children: React.ReactNode }) {
  const t = await getT();
  const own = await getLegalText(page);
  // Better no terms for a moment than those of somebody else.
  if (!own) return <PublicPage title={t(title)}>{t('This page can’t be shown right now. Please try again in a minute.')}</PublicPage>;
  return (
    <PublicPage title={t(title)}>
      <p>{t('Last updated: {date}', { date: new Intl.DateTimeFormat(t.language === SOURCE_LANGUAGE ? 'en-GB' : t.language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(own.version)) })}</p>
      {own.isOriginal && <p role="note">{t('This text is not available in your language yet.')}</p>}
      {own.text ? <Markdown remarkPlugins={[remarkGfm]}>{own.text}</Markdown> : <div lang={SOURCE_LANGUAGE}>{children}</div>}
      <LegalContact />
    </PublicPage>
  );
}

export async function EmailLink() {
  const { contactEmail } = await getCompany();
  return <a href={`mailto:${contactEmail}`}>{contactEmail}</a>;
}

/** Who to write to, on every legal page. */
async function LegalContact() {
  const t = await getT();
  const { legalName, address, phone, complaintsOfficer } = await getCompany();
  return (
    <>
      <h2 id="contact">{t('Contact and complaints')}</h2>
      <p>
        {legalName}
        <br />
        {address}
        <br />
        <EmailLink />
        {phone && (
          <>
            <br />
            {phone}
          </>
        )}
      </p>
      {complaintsOfficer && <p>{t('Complaints (grievance) officer: {complaintsOfficer}', { complaintsOfficer })}</p>}
      <p>
        {t('We confirm that we received a complaint within 48 hours, and answer it within one month. If you are not satisfied, you can still go to the consumer or data protection authority where you live.')}
      </p>
    </>
  );
}
