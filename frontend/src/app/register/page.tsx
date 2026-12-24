import type { Metadata } from 'next';
import { Suspense } from 'react';
import { RegisterForm } from './register-form';
import { getT } from '@/lib/server/language';
import { LanguageSwitch } from '@/components/language-switch';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t('Create account'),
    description: t('Create an account to book consultations.'),
  };
}

export default async function RegisterPage() {
  const t = await getT();
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm space-y-6">
        <LanguageSwitch className="flex justify-end" />
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold">{t('Create your account')}</h1>
          <p className="text-sm text-muted-foreground">
            {t('One account for booking and managing expert consultations.')}
          </p>
        </div>
        <Suspense fallback={null}>
          <RegisterForm />
        </Suspense>
      </div>
    </main>
  );
}
