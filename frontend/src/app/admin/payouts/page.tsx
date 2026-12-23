'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AdminList, Person } from '@/components/admin/admin-list';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { DataView } from '@/components/data-view';
import { useAuth } from '@/components/providers/auth-provider';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { adminApi } from '@/lib/api';
import type { AdminPayoutDetails } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { formatDate, formatMoney } from '@/lib/utils/format';

const STATUSES = ['REQUESTED', 'PROCESSING', 'COMPLETED', 'CANCELLED', 'FAILED'];

export default function PayoutsPage() {
  return (
    <Suspense>
      <Payouts />
    </Suspense>
  );
}

function Payouts() {
  const { user: me } = useAuth();
  const isSuperAdmin = me?.role === 'SUPER_ADMIN';
  const status = useSearchParams().get('status') ?? '';
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <>
      <AdminList
        key={status}
        name="payouts"
        title="Payouts"
        description={
          isSuperAdmin
            ? 'Approve a request, transfer the money from your bank, then record the transfer here.'
            : 'Payouts are approved and transferred by a super admin.'
        }
        searchHint="Search by consultant or payout reference"
        initial={STATUSES.includes(status) ? { status } : {}}
        filters={[{ name: 'status', all: 'All statuses', values: STATUSES }]}
        load={adminApi.listPayouts}
        head={['Requested', 'Consultant', 'Amount', 'To', 'Status', '']}
        row={(payout) => (
          <>
            <td className="whitespace-nowrap">{formatDate(payout.createdAt)}</td>
            <td>
              <Person user={payout.consultant.user} />
            </td>
            <td className="whitespace-nowrap font-medium">{formatMoney(payout.amount, payout.currency)}</td>
            <td>
              {payout.bankDetails.bankName} {payout.bankDetails.accountNumber}
            </td>
            <td>
              <StatusBadge status={payout.status} />
              {payout.failureReason && <p className="mt-1 text-muted-foreground">{payout.failureReason}</p>}
            </td>
            <td>
              {isSuperAdmin && (
                <Button size="sm" variant="outline" onClick={() => setOpenId(payout.id)}>
                  Open
                </Button>
              )}
            </td>
          </>
        )}
      />
      <Dialog open={openId !== null} onOpenChange={(open) => !open && setOpenId(null)}>
        {openId && <PayoutDialog id={openId} />}
      </Dialog>
    </>
  );
}

function PayoutDialog({ id }: { id: string }) {
  const query = useQuery({
    queryKey: ['admin', 'payout', id],
    queryFn: () => adminApi.getPayout(id),
    gcTime: 0, // Bank details do not stay in memory after closing.
  });
  return (
    <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Payout</DialogTitle>
        <DialogDescription>That you opened these bank details is written to the audit log.</DialogDescription>
      </DialogHeader>
      <DataView query={query}>{(payout) => <PayoutDetails payout={payout} />}</DataView>
    </DialogContent>
  );
}

function PayoutDetails({ payout }: { payout: AdminPayoutDetails }) {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const approve = useAction(adminApi.approvePayout, { success: 'Approved. You can transfer the money now' });
  const complete = useAction(adminApi.completePayout, { success: 'Recorded as transferred' });
  const cancel = useAction(({ id, reason }: { id: string; reason: string }) => adminApi.cancelPayout(id, reason), {
    success: 'Payout cancelled',
  });
  const amount = formatMoney(payout.amount, payout.currency);
  const { bankDetails: bank, balance } = payout;

  return (
    <>
      <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-2 text-sm [&_dd]:break-all [&_dt]:text-muted-foreground">
        <dt>Status</dt>
        <dd>
          <StatusBadge status={payout.status} />
        </dd>
        <dt>Amount</dt>
        <dd className="font-medium">{amount}</dd>
        <dt>Reference</dt>
        <dd>{payout.payoutReference}</dd>
        <dt>Consultant</dt>
        <dd>
          <Person user={payout.consultant.user} />
        </dd>
        <dt>Account holder</dt>
        <dd>{bank.accountName}</dd>
        <dt>Bank</dt>
        <dd>{bank.bankName}</dd>
        <dt>Account number</dt>
        <dd>{bank.accountNumber}</dd>
        <dt>Bank code</dt>
        <dd>{bank.bankCode}</dd>
        {balance && (
          <>
            <dt>Earned in total</dt>
            <dd>{formatMoney(balance.earned, balance.currency)}</dd>
            <dt>Paid out before</dt>
            <dd>{formatMoney(balance.paidOut, balance.currency)}</dd>
          </>
        )}
      </dl>
      {(payout.status === 'REQUESTED' || payout.status === 'PROCESSING') && (
        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={() =>
              setConfirmation({
                title: 'Cancel this payout?',
                description: `Only do this if ${amount} was not transferred: the consultant can request it again.`,
                confirm: 'Cancel payout',
                destructive: true,
                text: { label: 'Reason, shown to the consultant', required: true },
                run: (reason) => cancel.mutateAsync({ id: payout.id, reason }),
              })
            }
          >
            Cancel payout
          </Button>
          {payout.status === 'REQUESTED' ? (
            <Button disabled={approve.isPending} onClick={() => approve.mutate(payout.id)}>
              Approve
            </Button>
          ) : (
            <Button
              onClick={() =>
                setConfirmation({
                  title: `Did you transfer ${amount}?`,
                  description:
                    'This only records the transfer; it does not send money. The consultant is told that it was paid. It cannot be undone.',
                  confirm: 'Yes, it was transferred',
                  run: () => complete.mutateAsync(payout.id),
                })
              }
            >
              Record transfer
            </Button>
          )}
        </DialogFooter>
      )}
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
