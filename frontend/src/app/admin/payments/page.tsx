'use client';

import { useState } from 'react';
import { AdminList, Person } from '@/components/admin/admin-list';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { useAuth } from '@/components/providers/auth-provider';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { adminApi } from '@/lib/api';
import { useAction } from '@/lib/hooks/use-action';
import { formatDateTime, formatMoney, humanize } from '@/lib/utils/format';

export default function PaymentsPage() {
  const { user: me } = useAuth();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const refund = useAction(({ id, reason }: { id: string; reason: string }) => adminApi.refundPayment(id, reason), {
    success: 'Refund sent to the payment gateway',
  });

  return (
    <>
      <AdminList
        name="payments"
        title="Payments"
        description={me?.role === 'SUPER_ADMIN' ? undefined : 'Refunds are made by a super admin.'}
        searchHint="Search by email, booking or payment reference"
        filters={[
          {
            name: 'status',
            all: 'All statuses',
            values: ['PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'REFUNDED', 'DISPUTED'],
          },
          { name: 'gateway', all: 'All gateways', values: ['STRIPE', 'RAZORPAY', 'PAYPAL'] },
        ]}
        load={adminApi.listPayments}
        head={['Date', 'Customer', 'Appointment', 'Amount', 'Gateway', 'Status', '']}
        row={(payment) => {
          const isRefundOwed = payment.status === 'SUCCEEDED' && payment.refundReason !== null;
          return (
            <>
              <td className="whitespace-nowrap">{formatDateTime(payment.createdAt)}</td>
              <td>
                <Person user={payment.user} />
              </td>
              <td>{payment.appointment?.bookingReference ?? '–'}</td>
              <td className="whitespace-nowrap font-medium">{formatMoney(payment.amount, payment.currency)}</td>
              <td>{humanize(payment.paymentGateway)}</td>
              <td>
                <StatusBadge
                  status={isRefundOwed ? 'PENDING' : payment.status}
                  label={isRefundOwed ? 'Refund on its way' : undefined}
                />
                {payment.refundReason && <p className="mt-1 text-muted-foreground">{payment.refundReason}</p>}
              </td>
              <td>
                {me?.role === 'SUPER_ADMIN' && payment.status === 'SUCCEEDED' && !isRefundOwed && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setConfirmation({
                        title: `Refund ${formatMoney(payment.amount, payment.currency)}?`,
                        description: `The full amount goes back to ${payment.user.email} and comes off the consultant's earnings. This cannot be undone.`,
                        confirm: 'Refund',
                        destructive: true,
                        text: { label: 'Reason', required: true },
                        run: (reason) => refund.mutateAsync({ id: payment.id, reason }),
                      })
                    }
                  >
                    Refund
                  </Button>
                )}
              </td>
            </>
          );
        }}
      />
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
