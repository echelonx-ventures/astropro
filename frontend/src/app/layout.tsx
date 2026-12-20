import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import Script from 'next/script';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { QueryProvider } from '@/components/providers/query-provider';
import { AuthProvider } from '@/components/providers/auth-provider';
import { NotificationProvider } from '@/components/providers/notification-provider';
import { Toaster } from '@/components/ui/toaster';
import { SentryErrorBoundary } from '@/components/SentryErrorBoundary';
import '@/styles/globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: {
    default: 'Consultancy Platform - Expert Legal, Astrology, Medical & Education Consultation',
    template: '%s | Consultancy Platform',
  },
  description:
    'Connect with verified consultants across legal, astrology, medical, and education domains. Book appointments, get AI-powered insights, and manage your consultations all in one place.',
  keywords: ['consultancy', 'legal advice', 'astrology', 'medical consultation', 'online education', 'expert advice'],
  authors: [{ name: 'Consultancy Platform' }],
  creator: 'Consultancy Platform',
  publisher: 'Consultancy Platform',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: 'https://platform.example.com',
    siteName: 'Consultancy Platform',
    title: 'Consultancy Platform - Expert Consultation Services',
    description: 'Connect with verified consultants across multiple domains.',
  },
  twitter: {
    card: 'summary',
    title: 'Consultancy Platform',
    description: 'Expert consultation services across multiple domains.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Stripe.js - loaded on all pages for payment */}
        <Script
          src="https://js.stripe.com/v3/"
          strategy="lazyOnload"
        />
        {/* Razorpay.js - loaded on all pages for payment */}
        <Script
          src="https://checkout.razorpay.com/v1/checkout.js"
          strategy="lazyOnload"
        />
        {/* PayPal SDK - loaded on all pages for payment */}
        {process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID && (
          <Script
            src={`https://www.paypal.com/sdk/js?client-id=${process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID}&currency=USD`}
            strategy="lazyOnload"
          />
        )}
      </head>
      <body className={`${inter.variable} font-sans antialiased`}>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <ThemeProvider>
          <QueryProvider>
            <AuthProvider>
              <NotificationProvider>
                <SentryErrorBoundary>
                  <main id="main-content" role="main">
                    {children}
                  </main>
                </SentryErrorBoundary>
                <Toaster />
              </NotificationProvider>
            </AuthProvider>
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}