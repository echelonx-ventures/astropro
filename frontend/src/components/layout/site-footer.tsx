'use client';

import Link from 'next/link';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';

export function FooterLinks() {
  return (
    <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-4 gap-y-1">
      {useSiteSettings()?.footer.map(({ name, link }) => (
        <Link key={`${name} ${link}`} href={link} className="hover:underline">
          {name}
        </Link>
      ))}
      <Link href="/contact" className="hover:underline">
        Contact
      </Link>
      <Link href="/terms" className="hover:underline">
        Terms
      </Link>
      <Link href="/privacy" className="hover:underline">
        Privacy
      </Link>
      <Link href="/refunds" className="hover:underline">
        Cancellations and refunds
      </Link>
    </nav>
  );
}

export function SiteFooter() {
  return (
    <footer className="space-y-2 border-t px-4 py-6 text-center text-sm text-muted-foreground">
      <FooterLinks />
      <p>
        © {new Date().getFullYear()} {useSiteSettings()?.name}
      </p>
    </footer>
  );
}
