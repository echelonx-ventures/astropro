'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DocumentDialog } from '@/components/admin/document-dialog';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { DataView, EmptyState, PageHeader, Pager } from '@/components/data-view';
import { StatusBadge } from '@/components/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import type { PendingConsultant } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { useStaff } from '@/lib/hooks/use-staff';
import { formatDate, formatMoney, humanize } from '@/lib/utils/format';
import { useFields } from '@/lib/hooks/use-fields';

export default function ApplicationsPage() {
  const { nameOf } = useFields();
  const mayDecide = useStaff().mayChange('consultants');
  const [page, setPage] = useState(1);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [document, setDocument] = useState<{ id: string; title: string } | null>(null);
  const query = useQuery({
    queryKey: ['admin', 'applications', page],
    queryFn: () => adminApi.listPendingConsultants({ page }),
    placeholderData: keepPreviousData,
  });
  const verify = useAction(({ id, notes }: { id: string; notes: string }) => adminApi.verifyConsultant(id, notes), {
    success: 'Consultant approved',
  });
  const reject = useAction(({ id, reason }: { id: string; reason: string }) => adminApi.rejectConsultant(id, reason), {
    success: 'Application rejected',
  });

  const askToApprove = (consultant: PendingConsultant) => {
    const hasApprovedDocument = consultant.documents.some((sent) => sent.status === 'APPROVED');
    setConfirmation({
      title: `Approve ${consultant.user.firstName} ${consultant.user.lastName}?`,
      description:
        (hasApprovedDocument ? '' : 'None of their documents has been accepted yet. ') +
        'They are listed publicly at once, and customers can book and pay them.',
      confirm: 'Approve',
      text: { label: 'Internal note (optional)' },
      run: (notes) => verify.mutateAsync({ id: consultant.id, notes }),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Applications" description="People who want to be consultants, longest waiting first." />
      <DataView query={query}>
        {({ items, totalPages }) =>
          items.length === 0 ? (
            <Card>
              <EmptyState title="No applications are waiting" />
            </Card>
          ) : (
            <>
              {items.map((consultant) => (
                <Card key={consultant.id}>
                  <CardHeader>
                    <CardTitle>
                      {consultant.user.firstName} {consultant.user.lastName}
                    </CardTitle>
                    <CardDescription>
                      {consultant.user.email}, sent {formatDate(consultant.updatedAt)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4 text-sm">
                    <div className="flex flex-wrap gap-2">
                      <Badge>{nameOf(consultant.domain)}</Badge>
                      {consultant.specialties.map((name) => (
                        <Badge key={name} variant="outline">
                          {name}
                        </Badge>
                      ))}
                    </div>
                    <dl className="grid gap-3 sm:grid-cols-3 [&_dt]:text-muted-foreground">
                      <div>
                        <dt>Experience</dt>
                        <dd>{consultant.yearsOfExperience ?? 0} years</dd>
                      </div>
                      <div>
                        <dt>Licence number</dt>
                        <dd>{consultant.licenseNumber ?? 'Not given'}</dd>
                      </div>
                      <div>
                        <dt>Price</dt>
                        <dd>
                          {formatMoney(consultant.consultationFee, consultant.currency)} for{' '}
                          {consultant.appointmentDurationMinutes} min
                        </dd>
                      </div>
                    </dl>
                    {consultant.tagline && <p className="font-medium">{consultant.tagline}</p>}
                    {consultant.bio && <p className="whitespace-pre-wrap">{consultant.bio}</p>}
                    <div>
                      <p className="mb-2 font-medium">Documents</p>
                      {consultant.documents.length === 0 ? (
                        <p className="text-muted-foreground">None sent yet.</p>
                      ) : (
                        <ul className="space-y-2">
                          {consultant.documents.map((sent) => (
                            <li key={sent.id} className="flex items-center gap-3">
                              <button
                                type="button"
                                className="text-primary hover:underline"
                                onClick={() =>
                                  setDocument({
                                    id: sent.id,
                                    title: `${humanize(sent.documentType)}, ${consultant.user.firstName} ${consultant.user.lastName}`,
                                  })
                                }
                              >
                                {humanize(sent.documentType)}
                              </button>
                              <StatusBadge status={sent.status} />
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className={mayDecide ? 'flex gap-2' : 'hidden'}>
                      <Button onClick={() => askToApprove(consultant)}>Approve</Button>
                      <Button
                        variant="outline"
                        onClick={() =>
                          setConfirmation({
                            title: `Reject ${consultant.user.firstName} ${consultant.user.lastName}?`,
                            description: 'They are told the reason, and can correct the application and send it again.',
                            confirm: 'Reject',
                            destructive: true,
                            text: { label: 'Reason, shown to the applicant', required: true },
                            run: (reason) => reject.mutateAsync({ id: consultant.id, reason }),
                          })
                        }
                      >
                        Reject
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
              <Pager page={page} totalPages={totalPages} onChange={setPage} />
            </>
          )
        }
      </DataView>
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
      <DocumentDialog document={document} onClose={() => setDocument(null)} />
    </div>
  );
}
