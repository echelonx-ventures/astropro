'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { DataView, PageHeader } from '@/components/data-view';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { appointmentsApi } from '@/lib/api';
import type { ConsultantAppointmentDetails } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { openVideoRoom } from '@/lib/open-video-room';
import { formatDateTime, formatMoney } from '@/lib/utils/format';

const REFUND_TEXT = {
  REFUNDED: 'Cancelled, and the customer was refunded',
  PROCESSING: 'Cancelled. The refund is on its way',
  NONE: 'Cancelled',
};

export default function ConsultantAppointmentPage() {
  const { id } = useParams<{ id: string }>();
  const query = useQuery({
    queryKey: ['consultant', 'appointment', id],
    queryFn: () => appointmentsApi.getAsConsultant(id),
  });

  return (
    <div className="space-y-6">
      <Link href="/consultant/appointments" className="text-sm text-muted-foreground hover:underline">
        ← All appointments
      </Link>
      <DataView query={query}>{(appointment) => <Details appointment={appointment} />}</DataView>
    </div>
  );
}

function Details({ appointment }: { appointment: ConsultantAppointmentDetails }) {
  const { id, status, user, payment, review } = appointment;
  const [notes, setNotes] = useState(appointment.consultantNotes ?? '');
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const saveNotes = useAction(() => appointmentsApi.saveConsultantNotes(id, notes), { success: 'Notes saved' });
  const finish = useAction((outcome: 'complete' | 'no-show') => appointmentsApi.finish(id, outcome), { success: 'Saved' });
  const cancel = useAction((reason: string) => appointmentsApi.cancelAsConsultant(id, reason), {
    success: ({ refund }) => REFUND_TEXT[refund],
  });

  const now = new Date();
  const hasStarted = new Date(appointment.scheduledAt) <= now;
  const isOver = new Date(appointment.endsAt) <= now;
  const isConfirmed = status === 'CONFIRMED';
  const canCancel = !isOver && ['PENDING', 'CONFIRMED', 'RESCHEDULED'].includes(status);

  return (
    <>
      <PageHeader title={`${user.firstName} ${user.lastName}`} description={`Reference ${appointment.bookingReference}`}>
        <StatusBadge status={status} />
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 text-sm sm:grid-cols-2 [&_dt]:text-muted-foreground">
                <div>
                  <dt>When</dt>
                  <dd>
                    {formatDateTime(appointment.scheduledAt)}, {appointment.durationMinutes} min
                  </dd>
                </div>
                <div>
                  <dt>Customer</dt>
                  <dd className="break-words">
                    {user.email}
                    <br />
                    {user.timezone.replace(/_/g, ' ')}
                  </dd>
                </div>
                <div>
                  <dt>Payment</dt>
                  <dd>
                    {payment ? (
                      <>
                        {formatMoney(payment.amount, payment.currency)} <StatusBadge status={payment.status} />
                      </>
                    ) : (
                      `${formatMoney(appointment.amountCharged, appointment.currency)}, not paid yet`
                    )}
                  </dd>
                </div>
                {payment?.status === 'SUCCEEDED' && (
                  <div>
                    <dt>Your share</dt>
                    <dd>{formatMoney(payment.consultantEarning, payment.currency)}</dd>
                  </div>
                )}
                {appointment.notes && (
                  <div className="sm:col-span-2">
                    <dt>Message from the customer</dt>
                    <dd className="whitespace-pre-wrap">{appointment.notes}</dd>
                  </div>
                )}
                {appointment.cancellationReason && (
                  <div className="sm:col-span-2">
                    <dt>Reason for cancelling</dt>
                    <dd>{appointment.cancellationReason}</dd>
                  </div>
                )}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                <Label htmlFor="notes" className="text-lg">
                  Private notes
                </Label>
              </CardTitle>
              <CardDescription>Only you can read these.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea id="notes" rows={6} maxLength={5000} value={notes} onChange={(e) => setNotes(e.target.value)} />
              <Button
                variant="outline"
                disabled={saveNotes.isPending || notes === (appointment.consultantNotes ?? '')}
                onClick={() => saveNotes.mutate(undefined)}
              >
                {saveNotes.isPending ? 'Saving…' : 'Save notes'}
              </Button>
            </CardContent>
          </Card>

          {review && (
            <Card>
              <CardHeader>
                <CardTitle>Review: {review.rating} of 5</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {review.title && <p className="font-medium">{review.title}</p>}
                {review.comment && <p>{review.comment}</p>}
                <Link href="/consultant/reviews" className="text-primary hover:underline">
                  {review.response ? 'See your reply' : 'Reply to it'}
                </Link>
              </CardContent>
            </Card>
          )}
        </div>

        {(isConfirmed || canCancel) && (
          <Card className="h-fit">
            <CardHeader>
              <CardTitle>Actions</CardTitle>
              {isConfirmed && !hasStarted && (
                <CardDescription>The video room opens 15 minutes before the start.</CardDescription>
              )}
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {isConfirmed && !isOver && <Button onClick={() => openVideoRoom(id)}>Join video call</Button>}
              {isConfirmed && hasStarted && (
                <>
                  <Button
                    variant={isOver ? 'default' : 'outline'}
                    disabled={finish.isPending}
                    onClick={() => finish.mutate('complete')}
                  >
                    Mark as completed
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      setConfirmation({
                        title: 'The customer did not come?',
                        description: 'The appointment is closed as a no-show. The customer is told and is not refunded.',
                        confirm: 'Mark as no-show',
                        run: () => finish.mutateAsync('no-show'),
                      })
                    }
                  >
                    Customer did not come
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    If you do nothing, it counts as completed 24 hours after the end.
                  </p>
                </>
              )}
              {canCancel && (
                <Button
                  variant="destructive"
                  onClick={() =>
                    setConfirmation({
                      title: 'Cancel this appointment?',
                      description: 'The customer is told the reason and gets back everything they paid. This cannot be undone.',
                      confirm: 'Cancel appointment',
                      destructive: true,
                      text: { label: 'Reason, shown to the customer', required: true },
                      run: (reason) => cancel.mutateAsync(reason),
                    })
                  }
                >
                  Cancel appointment
                </Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
