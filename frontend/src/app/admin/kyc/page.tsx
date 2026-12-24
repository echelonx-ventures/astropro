'use client';

import { useState } from 'react';
import { AdminList, Person } from '@/components/admin/admin-list';
import { DocumentDialog } from '@/components/admin/document-dialog';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { adminApi } from '@/lib/api';
import { useAction } from '@/lib/hooks/use-action';
import { useStaff } from '@/lib/hooks/use-staff';
import { formatDate, humanize } from '@/lib/utils/format';

export default function DocumentsReviewPage() {
  const mayDecide = useStaff().mayChange('consultants');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [document, setDocument] = useState<{ id: string; title: string } | null>(null);
  const approve = useAction(({ id, notes }: { id: string; notes: string }) => adminApi.approveDocument(id, notes), {
    success: 'Document accepted',
  });
  const reject = useAction(({ id, notes }: { id: string; notes: string }) => adminApi.rejectDocument(id, notes), {
    success: 'Document rejected',
  });

  return (
    <>
      <AdminList
        name="documents"
        title="Documents"
        description="Identity papers and licences. Accepting one does not approve the consultant: do that under Applications."
        searchHint="Search by name or email"
        initial={{ status: 'PENDING' }}
        filters={[
          { name: 'status', all: 'All statuses', values: ['PENDING', 'APPROVED', 'REJECTED'] },
          {
            name: 'documentType',
            all: 'All documents',
            values: ['PASSPORT', 'NATIONAL_ID', 'DRIVING_LICENSE', 'PROFESSIONAL_LICENSE'],
          },
        ]}
        load={adminApi.listDocuments}
        head={['Person', 'Document', 'Sent', 'Status', '']}
        row={(record) => (
          <>
            <td>
              <Person user={record.user} />
            </td>
            <td>
              {humanize(record.documentType)}
              <div className="text-muted-foreground">{record.documentNumber}</div>
            </td>
            <td className="whitespace-nowrap">{formatDate(record.createdAt)}</td>
            <td>
              <StatusBadge status={record.status} />
              {record.reviewNotes && <p className="mt-1 text-muted-foreground">{record.reviewNotes}</p>}
            </td>
            <td>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setDocument({
                      id: record.id,
                      title: `${humanize(record.documentType)}, ${record.user.firstName} ${record.user.lastName}`,
                    })
                  }
                >
                  View
                </Button>
                {mayDecide && record.status === 'PENDING' && (
                  <>
                    <Button
                      size="sm"
                      onClick={() =>
                        setConfirmation({
                          title: 'Accept this document?',
                          description: `${humanize(record.documentType)} of ${record.user.firstName} ${record.user.lastName}.`,
                          confirm: 'Accept',
                          text: { label: 'Note, shown to the applicant (optional)' },
                          run: (notes) => approve.mutateAsync({ id: record.id, notes }),
                        })
                      }
                    >
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setConfirmation({
                          title: 'Reject this document?',
                          description: 'The person is told the reason and can send another one.',
                          confirm: 'Reject',
                          destructive: true,
                          text: { label: 'Reason, shown to the applicant', required: true },
                          run: (notes) => reject.mutateAsync({ id: record.id, notes }),
                        })
                      }
                    >
                      Reject
                    </Button>
                  </>
                )}
              </div>
            </td>
          </>
        )}
      />
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
      <DocumentDialog document={document} onClose={() => setDocument(null)} />
    </>
  );
}
