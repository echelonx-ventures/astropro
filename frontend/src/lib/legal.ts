/**
 * Facts the legal pages need about the business. They come from the build
 * environment (see "Legal pages" in .env.example); docker-compose.prod.yml
 * refuses to build the site without them.
 */
const value = (text: string | undefined, placeholder: string) => text?.trim() || `[${placeholder}]`;

export const LEGAL = {
  /** Shown on the pages. Change it, and LEGAL_VERSION in the API, whenever the text changes. */
  updated: '23 December 2026',
  site: 'Consultancy Platform',
  company: value(process.env.NEXT_PUBLIC_LEGAL_NAME, 'registered business name'),
  address: value(process.env.NEXT_PUBLIC_LEGAL_ADDRESS, 'registered address'),
  email: value(process.env.NEXT_PUBLIC_LEGAL_EMAIL, 'contact email'),
  /** Country or state whose law applies, e.g. "India". */
  law: value(process.env.NEXT_PUBLIC_LEGAL_JURISDICTION, 'country'),
  /** Name of the person who handles complaints. Required by law in India. */
  complaintsOfficer: process.env.NEXT_PUBLIC_LEGAL_COMPLAINTS_OFFICER?.trim() || '',
};
