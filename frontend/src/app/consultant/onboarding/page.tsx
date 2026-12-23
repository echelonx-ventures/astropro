'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ApplicationForm } from '@/components/consultant/application-form';
import { IdentityDocuments } from '@/components/consultant/identity-documents';
import { DataView, PageHeader } from '@/components/data-view';
import { useAuth } from '@/components/providers/auth-provider';
import { StatusBadge } from '@/components/status-badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { consultantsApi } from '@/lib/api';
import { homePathForRole } from '@/lib/constants/roles';

const STATUS_TEXT = {
  PENDING: 'We are reviewing your application. You will get a message as soon as it is decided.',
  REJECTED: 'Your application was not approved. Correct it below and send it again.',
  VERIFIED: 'You are approved. Customers can find and book you.',
};

export default function ConsultantOnboardingPage() {
  const { user, refreshUser } = useAuth();
  const query = useQuery({ queryKey: ['consultant', 'application'], queryFn: consultantsApi.getApplication });

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Link href={homePathForRole(user?.role)} className="text-sm text-muted-foreground hover:underline">
        ← Back to your dashboard
      </Link>
      <PageHeader title="Become a consultant" description="Tell us about your work. We check every application by hand." />

      <DataView query={query}>
        {(application) => (
          <>
            {application && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between gap-4">
                    Your application
                    <StatusBadge
                      status={application.verificationStatus}
                      label={{ PENDING: 'In review', REJECTED: 'Not approved', VERIFIED: 'Approved' }[application.verificationStatus]}
                    />
                  </CardTitle>
                  <CardDescription>{STATUS_TEXT[application.verificationStatus]}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {application.verificationStatus === 'REJECTED' && application.rejectionReason && (
                    <p className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm">
                      <span className="font-medium">Reason:</span> {application.rejectionReason}
                    </p>
                  )}
                  <Link href="/consultant/dashboard" className={buttonVariants({ variant: 'outline' })}>
                    Go to the consultant area
                  </Link>
                </CardContent>
              </Card>
            )}

            {(!application || application.verificationStatus === 'REJECTED') && (
              <ApplicationForm
                previous={application}
                onSent={() => {
                  void refreshUser();
                  window.scrollTo({ top: 0 });
                }}
              />
            )}

            {application && application.verificationStatus !== 'VERIFIED' && (
              <Card>
                <CardHeader>
                  <CardTitle>Identity and licence</CardTitle>
                  <CardDescription>
                    Send a photo ID, and your professional licence if your work needs one. We cannot approve you without them.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <IdentityDocuments documents={application.documents} />
                </CardContent>
              </Card>
            )}
          </>
        )}
      </DataView>
    </div>
  );
}
