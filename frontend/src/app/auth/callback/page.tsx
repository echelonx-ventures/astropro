'use client';

import { useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { homePathForRole } from '@/lib/constants/roles';
import { useT } from '@/lib/i18n/use-t';

/**
 * Landing page after Google sign-in: the API has set the session cookies and
 * redirected here. Send the user to the home page for their role.
 */
function AuthCallbackContent() {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const error = searchParams.get('error');
  const { user, isLoading } = useAuth();

  useEffect(() => {
    if (error) {
      router.replace(`/login?error=${encodeURIComponent(error)}`);
      return;
    }
    if (isLoading) return;
    // No user: the session is gone (or the API is unreachable). `reauth`
    // stops the middleware from bouncing back here in a loop.
    router.replace(user ? homePathForRole(user.role) : '/login?reauth=1');
  }, [error, isLoading, user, router]);

  return (
    <div className="flex min-h-screen items-center justify-center" role="status" aria-label={t('Signing you in')}>
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}>
      <AuthCallbackContent />
    </Suspense>
  );
}
