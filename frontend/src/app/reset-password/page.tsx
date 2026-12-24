'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { authApi } from '@/lib/api';
import { passwordProblem } from '@/lib/password';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/use-toast';
import { Loader2, Lock, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { useT } from '@/lib/i18n/use-t';

function ResetPasswordContent() {
  const t = useT();
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [validToken, setValidToken] = useState<boolean | null>(null);

  useEffect(() => {
    if (!token) {
      setValidToken(false);
      toast({
        title: t('Invalid link'),
        description: t('Password reset token is missing'),
        variant: 'destructive',
      });
    } else {
      setValidToken(true);
    }
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (password !== confirmPassword) {
      toast({ title: t('Error'), description: t('Passwords do not match'), variant: 'destructive' });
      return;
    }
    const problem = passwordProblem(password);
    if (problem) {
      toast({ title: t('Error'), description: problem, variant: 'destructive' });
      return;
    }

    try {
      setIsLoading(true);
      await authApi.resetPassword({ token, password });
      toast({ title: t('Success'), description: t('Password reset successfully') });
      router.push('/login');
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({ title: t('Error'), description: t.message(err.data?.message || 'Failed to reset password'), variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  if (validToken === false) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-sm space-y-6 text-center">
          <Lock className="mx-auto h-12 w-12 text-muted-foreground" />
          <h1 className="text-2xl font-semibold">{t('Invalid Reset Link')}</h1>
          <p className="text-muted-foreground">{t('This password reset link is invalid or has expired.')}</p>
          <Link href="/forgot-password">
            <Button>{t('Request New Link')}</Button>
          </Link>
        </div>
      </main>
    );
  }

  if (validToken === null) {
    return (
      <main className="flex min-h-screen items-center justify-center px-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <Link href="/login" className="flex items-center gap-2 text-sm text-muted-foreground hover:underline mb-4 inline-flex">
          <ArrowLeft className="h-4 w-4" />
          {t('Back to Sign in')}
        </Link>

        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold">{t('Reset your password')}</h1>
          <p className="text-sm text-muted-foreground">
            {t('Enter your new password below.')}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="password">{t('New Password')}</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-10 pr-10"
                placeholder={t('Enter new password')}
                disabled={isLoading}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword">{t('Confirm Password')}</Label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="pl-10"
                placeholder={t('Confirm new password')}
                disabled={isLoading}
              />
            </div>
          </div>
          <Button type="submit" className="w-full" disabled={isLoading}>
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            {t('Reset Password')}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          {t.rich('Remember your password? <1>Sign in</1>', [<Link href="/login" className="underline" />])}
        </p>
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}>
      <ResetPasswordContent />
    </Suspense>
  );
}