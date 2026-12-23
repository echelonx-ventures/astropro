import Link from 'next/link';
import { LEGAL } from '@/lib/legal';

export function LegalLinks() {
  return (
    <nav aria-label="Legal" className="flex flex-wrap justify-center gap-x-4 gap-y-1">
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
      <LegalLinks />
      <p>
        © {new Date().getFullYear()} {LEGAL.site}
      </p>
    </footer>
  );
}
