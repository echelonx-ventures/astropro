'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { authApi } from '@/lib/api';
import type { TwoFactorSetupResponse } from '@/lib/api/types';
import { BackupCodes } from '@/components/backup-codes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { toast } from '@/components/ui/use-toast';
import { Loader2, Shield, CheckCircle, Copy, Eye, EyeOff } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { SiteFooter } from '@/components/layout/site-footer';

export default function TwoFactorSetupPage() {
  const { user, isLoading: authLoading, refreshUser } = useAuth();
  const router = useRouter();
  const [setupData, setSetupData] = useState<TwoFactorSetupResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const requested = useRef(false);
  const [code, setCode] = useState('');

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    // Every request makes a new secret, so ask once per visit.
    if (!user || requested.current) return;
    requested.current = true;
    if (user.twoFactorEnabled) router.replace('/settings');
    else fetchSetup();
  }, [user, router]);

  const fetchSetup = async () => {
    try {
      const data = await authApi.setupTwoFactor();
      setSetupData(data);
    } catch (error) {
      console.error('Failed to fetch 2FA setup:', error);
      toast({ title: 'Error', description: 'Failed to load 2FA setup', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerify = async () => {
    if (!code || code.length !== 6) {
      toast({ title: 'Error', description: 'Enter a valid 6-digit code', variant: 'destructive' });
      return;
    }
    try {
      setVerifying(true);
      await authApi.verifyTwoFactor({ code });
      toast({ title: 'Success', description: 'Two-factor authentication enabled!' });
      setEnabled(true);
      await refreshUser();
    } catch (error: unknown) {
      const err = error as { data?: { message?: string } };
      toast({ title: 'Error', description: err.data?.message || 'Invalid code', variant: 'destructive' });
    } finally {
      setVerifying(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: 'Copied', description: 'Copied to clipboard' });
  };

  if (authLoading) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!user) {
    return null;
  }

  const isStaff = user.role === 'ADMIN' || user.role === 'SUPER_ADMIN';

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-md items-center justify-between px-4 py-4">
          <a href="/settings" className="flex items-center gap-2 text-sm text-muted-foreground hover:underline">
            <Shield className="h-4 w-4" />
            Back to Settings
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-md flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <div className="mb-8 text-center">
            <div className="p-3 bg-primary/10 rounded-full w-fit mx-auto mb-4">
              <Shield className="h-8 w-8 text-primary" />
            </div>
            <h1 className="text-2xl font-bold">Two-Factor Authentication</h1>
            <p className="text-muted-foreground mt-2">
              {isStaff
                ? 'The admin area needs it, because it opens other people\'s data'
                : 'Add an extra layer of security to your account'}
            </p>
          </div>

          {isLoading ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
              </CardContent>
            </Card>
          ) : enabled && setupData ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CheckCircle className="h-5 w-5 text-green-600" />
                  Two-factor is on: save your backup codes
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <BackupCodes codes={setupData.backupCodes} />
                <Button className="w-full" onClick={() => router.push(isStaff ? '/admin' : '/settings')}>
                  I have saved them
                </Button>
              </CardContent>
            </Card>
          ) : setupData ? (
            <Card>
              <CardHeader>
                <CardTitle>Setup Authenticator App</CardTitle>
                <CardDescription>
                  In your authenticator app (Google Authenticator, Authy, etc.) add an account and enter this setup key. The key type is time-based.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="text-center space-y-4">
                  <div className="space-y-2">
                    <Label>Setup Key</Label>
                    <div className="flex items-center gap-2">
                      <Input
                        value={showSecret ? setupData.secret : '••••••••••••••••'}
                        readOnly
                        className="flex-1 font-mono text-center text-lg"
                      />
                      <Button variant="outline" size="icon" onClick={() => setShowSecret(!showSecret)}>
                        {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                      <Button variant="outline" size="icon" onClick={() => copyToClipboard(setupData.secret)}>
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Keep this key private. On your phone?{' '}
                      <a href={setupData.otpauthUrl} className="underline">
                        Open in your authenticator app
                      </a>
                    </p>
                  </div>
                </div>

                <Separator />

                <div className="space-y-4">
                  <Label htmlFor="code">Enter 6-digit Code</Label>
                  <Input
                    id="code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    maxLength={6}
                    className="text-center text-2xl tracking-widest font-mono"
                    autoComplete="one-time-code"
                  />
                </div>

                <Button className="w-full" onClick={handleVerify} disabled={verifying || code.length !== 6}>
                  {verifying ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Verify & Enable
                </Button>
              </CardContent>
            </Card>
          ) : null}

          <p className="text-center text-sm text-muted-foreground mt-6">
            <a href="/settings" className="underline">Back to Settings</a>
          </p>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}