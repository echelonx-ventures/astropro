import type { Metadata } from 'next';
import { SiteFooter } from '@/components/layout/site-footer';

export const metadata: Metadata = {
  title: 'Expert Consultancy Platform',
  description:
    'Connect with verified legal, astrology, medical and education consultants. Book appointments and manage consultations in one place.',
};

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <span className="text-lg font-semibold">Consultancy Platform</span>
          <nav className="flex items-center gap-4 text-sm">
            <a href="/consultants" className="hover:underline">
              Consultants
            </a>
            <a href="/login" className="hover:underline">
              Sign in
            </a>
            <a
              href="/register"
              className="rounded-md bg-primary px-3 py-1.5 text-primary-foreground"
            >
              Get started
            </a>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-1 flex-col items-center justify-center gap-6 px-4 py-24 text-center">
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
          Expert consultation, on your schedule
        </h1>
        <p className="max-w-xl text-muted-foreground">
          Connect with verified consultants across legal, astrology, medical and
          education domains. Book appointments, attend video sessions and manage
          everything in one place.
        </p>
        <div className="flex gap-3">
          <a
            href="/register"
            className="rounded-md bg-primary px-5 py-2.5 text-primary-foreground"
          >
            Get started
          </a>
          <a
            href="/consultants"
            className="rounded-md border px-5 py-2.5"
          >
            Browse consultants
          </a>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}