import type { Metadata } from 'next';
import { Inter, Lora, Merriweather, Nunito, Poppins } from 'next/font/google';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { QueryProvider } from '@/components/providers/query-provider';
import { SiteGate } from '@/components/providers/site-gate';
import { AuthProvider } from '@/components/providers/auth-provider';
import { NotificationProvider } from '@/components/providers/notification-provider';
import { Toaster } from '@/components/ui/toaster';
import { ConsentDialog } from '@/components/consent-dialog';
import { VerifyEmailBanner } from '@/components/verify-email-banner';
import { SentryErrorBoundary } from '@/components/SentryErrorBoundary';
import { API_URL } from '@/lib/api-url';
import { directionOf } from '@/lib/i18n/choose';
import { createT } from '@/lib/i18n/translate';
import { LanguageProvider } from '@/lib/i18n/use-t';
import { getLanguage } from '@/lib/server/language';
import { languageLinks } from '@/lib/server/language-links';
import { getRawSite, getSite } from '@/lib/server/site';
import { AccountLanguage } from '@/components/language-switch';
import '@/styles/globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
// A site can choose these (lib/site-css.ts). A browser loads only those that a page uses.
const poppins = Poppins({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-poppins', preload: false });
const nunito = Nunito({ subsets: ['latin'], variable: '--font-nunito', preload: false });
const lora = Lora({ subsets: ['latin'], variable: '--font-lora', preload: false });
const merriweather = Merriweather({ subsets: ['latin'], weight: ['400', '700'], variable: '--font-merriweather', preload: false });
const fonts = [inter, poppins, nunito, lora, merriweather].map(({ variable }) => variable).join(' ');

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  const name = site?.name ?? '';
  const title = [name, site?.headline].filter(Boolean).join(' - ');
  const description = site?.intro;
  return {
    ...(await languageLinks()),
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
  const [site, { language, dictionary }] = await Promise.all([getRawSite(), getLanguage()]);
  const t = createT(language, dictionary);
  const mode = site?.design.mode;
  return (
    <html lang={language} dir={directionOf(language)} className={fonts} suppressHydrationWarning>
      <body className="font-sans antialiased">
        <LanguageProvider language={language} dictionary={dictionary}>
          <a href="#main-content" className="skip-link">
            {t('Skip to main content')}
          </a>
          <ThemeProvider forcedTheme={mode === 'light' || mode === 'dark' ? mode : undefined}>
            <QueryProvider>
              <SiteGate initial={site}>
                <AuthProvider>
                  <NotificationProvider>
                    <SentryErrorBoundary>
                      <AccountLanguage />
                      <VerifyEmailBanner />
                      <ConsentDialog />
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
        </LanguageProvider>
      </body>
    </html>
  );
}
