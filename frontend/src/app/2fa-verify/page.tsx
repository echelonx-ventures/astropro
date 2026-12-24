'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { authApi } from '@/lib/api';
import { homePathForRole, safeCallbackUrl } from '@/lib/constants/roles';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { toast } from '@/components/ui/use-toast';
import { Loader2, Shield, Eye, EyeOff } from 'lucide-react';
import { useT } from '@/lib/i18n/use-t';

export default function TwoFactorVerifyPage() {
  const t = useT();
  const router = useRouter();
  const { refreshUser } = useAuth();
  const [code, setCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showCode, setShowCode] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length < 6) return;
    try {
      setIsLoading(true);
      const result = await authApi.completeOAuthTwoFactor(code);
      await refreshUser();
      router.replace(safeCallbackUrl(new URLSearchParams(window.location.search).get('callbackUrl')) ?? homePathForRole(result.user.role));
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({ title: t('Error'), description: t.message(err.data?.message || 'Invalid code'), variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="p-3 bg-primary/10 rounded-full w-fit mx-auto mb-4">
            <Shield className="h-8 w-8 text-primary" />
          </div>
          <CardTitle>{t('Two-Factor Authentication')}</CardTitle>
          <CardDescription>
            {t('Enter the 6-digit code from your authenticator app, or one of your backup codes')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="code">{t('Verification Code')}</Label>
              <div className="relative">
                <Input
                  id="code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123456"
                  maxLength={16}
                  className="text-center text-2xl tracking-widest font-mono pl-10 pr-10"
                  autoComplete="one-time-code"
                  disabled={isLoading}
                />
                <button
                  type="button"
                  onClick={() => setShowCode(!showCode)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showCode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={isLoading || code.trim().length < 6}>
              {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              {t('Verify')}
            </Button>
          </form>
          <p className="text-center text-sm text-muted-foreground mt-4">
            <Link href="/login" className="underline">{t('Back to sign in')}</Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
