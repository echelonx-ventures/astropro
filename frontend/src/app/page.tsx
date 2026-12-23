import type { Metadata } from 'next';
import Link from 'next/link';
import { BookOpen, HeartPulse, Scale, Sparkles } from 'lucide-react';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { Button } from '@/components/ui/button';

export const metadata: Metadata = {
  title: 'Expert Consultancy Platform',
  description:
    'Connect with verified legal, astrology, medical and education consultants. Book appointments and manage consultations in one place.',
};

const FIELDS = [
  { domain: 'LEGAL', name: 'Legal', text: 'Contracts, family, property and work', icon: Scale },
  { domain: 'MEDICAL', name: 'Medical', text: 'A talk about symptoms, reports and next steps', icon: HeartPulse },
  { domain: 'EDUCATION', name: 'Education', text: 'Courses, applications and study plans', icon: BookOpen },
  { domain: 'ASTROLOGY', name: 'Astrology', text: 'Birth charts and personal readings', icon: Sparkles },
];

const STEPS = [
  { title: 'Choose a consultant', text: 'Compare experience, reviews and prices.' },
  { title: 'Book and pay online', text: 'Pick a free time. It is shown in your own timezone.' },
  { title: 'Meet by video', text: 'Join from your browser, on a computer or a phone.' },
];

/** Each of these is explained on the terms, pricing and refund pages. */
const PROMISES = [
  { title: 'Reviewed before listing', text: 'We review the identity documents and licence details of every consultant.' },
  { title: 'The full price first', text: 'You see it before you book. No subscription and no booking fee.' },
  { title: 'Refund if you cancel in time', text: 'You get all your money back before the deadline, normally 24 hours ahead.' },
];

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <section className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-4 py-16 text-center sm:py-24">
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">Expert consultation, on your schedule</h1>
        <p className="max-w-xl text-muted-foreground">
          Talk to a legal, medical, education or astrology consultant by video. Book, pay and share documents in one place.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild size="lg">
            <Link href="/consultants">Find a consultant</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/register">Create an account</Link>
          </Button>
        </div>
      </section>

      <section aria-labelledby="fields" className="border-t bg-muted/50 py-12">
        <div className="mx-auto max-w-6xl px-4">
          <h2 id="fields" className="mb-6 text-2xl font-bold">What do you need help with?</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FIELDS.map(({ domain, name, text, icon: Icon }) => (
              <li key={domain}>
                <Link
                  href={`/consultants?domain=${domain}`}
                  className="block h-full rounded-lg border bg-card p-6 transition-shadow hover:shadow-md"
                >
                  <Icon className="mb-3 h-6 w-6" aria-hidden="true" />
                  <span className="block font-semibold">{name}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="steps" className="py-12">
        <div className="mx-auto max-w-6xl px-4">
          <h2 id="steps" className="mb-6 text-2xl font-bold">How it works</h2>
          <ol className="grid gap-6 md:grid-cols-3">
            {STEPS.map(({ title, text }, index) => (
              <li key={title} className="flex gap-4">
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                >
                  {index + 1}
                </span>
                <div>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="promises" className="border-t py-12">
        <div className="mx-auto max-w-6xl px-4">
          <h2 id="promises" className="mb-6 text-2xl font-bold">What you can count on</h2>
          <ul className="grid gap-6 md:grid-cols-3">
            {PROMISES.map(({ title, text }) => (
              <li key={title}>
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
