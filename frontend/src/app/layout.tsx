import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { QueryProvider } from '@/components/providers/query-provider';
import { SiteGate } from '@/components/providers/site-gate';
import { AuthProvider } from '@/components/providers/auth-provider';
import { NotificationProvider } from '@/components/providers/notification-provider';
import { Toaster } from '@/components/ui/toaster';
import { VerifyEmailBanner } from '@/components/verify-email-banner';
import { SentryErrorBoundary } from '@/components/SentryErrorBoundary';
import { API_URL } from '@/lib/api-url';
import { getSite } from '@/lib/server/site';
import '@/styles/globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  const name = site?.name ?? '';
  const title = [name, site?.headline].filter(Boolean).join(' - ');
  const description = site?.intro;
  return {
    title: { default: title, template: name ? `%s | ${name}` : '%s' },
    description,
    icons: { icon: site?.logo ? API_URL + site.logo : '/favicon.svg' },
    formatDetection: { email: false, address: false, telephone: false },
    openGraph: { type: 'website', siteName: name, title, description },
    twitter: { card: 'summary', title, description },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, 'max-video-preview': -1, 'max-image-preview': 'large', 'max-snippet': -1 },
    },
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const site = await getSite();
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans antialiased`}>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <ThemeProvider>
          <QueryProvider>
            <SiteGate initial={site}>
              <AuthProvider>
                <NotificationProvider>
                  <SentryErrorBoundary>
                    <VerifyEmailBanner />
                    <main id="main-content" role="main">
                      {children}
                    </main>
                  </SentryErrorBoundary>
                  <Toaster />
                </NotificationProvider>
              </AuthProvider>
            </SiteGate>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
