'use client';

import { useState } from 'react';
import Link from 'next/link';
import { authApi } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/use-toast';
import { Loader2, Mail, ArrowLeft } from 'lucide-react';
import { useT } from '@/lib/i18n/use-t';
import { LanguageSwitch } from '@/components/language-switch';

export default function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;

    try {
      setIsLoading(true);
      await authApi.forgotPassword({ email });
      setSubmitted(true);
      toast({
        title: t('Email sent'),
        description: t('If an account exists, a password reset link has been sent.'),
      });
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({
        title: t('Error'),
        description: t.message(err.data?.message || 'Failed to send reset email'),
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <LanguageSwitch className="flex justify-end" />
        <Link href="/login" className="flex items-center gap-2 text-sm text-muted-foreground hover:underline mb-4 inline-flex">
          <ArrowLeft className="h-4 w-4" />
          {t('Back to Sign in')}
        </Link>

        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold">{t('Forgot password?')}</h1>
          <p className="text-sm text-muted-foreground">
            {t("Enter your email and we'll send you a link to reset your password.")}
          </p>
        </div>

        {!submitted ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">{t('Email')}</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-10"
                  placeholder={t('you@example.com')}
                  disabled={isLoading}
                />
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {t('Send reset link')}
            </Button>
          </form>
        ) : (
          <div className="space-y-4 text-center">
            <div className="p-4 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800">
              <p className="text-green-800 dark:text-green-200">
                {t('Check your email for the password reset link. The link expires in 1 hour.')}
              </p>
            </div>
            <Link href="/login">
              <Button variant="outline" className="w-full">
                {t('Back to Sign in')}
              </Button>
            </Link>
          </div>
        )}

        <p className="text-center text-sm text-muted-foreground">
          {t.rich('Remember your password? <1>Sign in</1>', [<Link href="/login" className="underline" />])}
        </p>
      </div>
    </main>
  );
}