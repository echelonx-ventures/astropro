'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Calendar, CreditCard, FileText, Loader2 } from 'lucide-react';
import { SiteHeader } from '@/components/layout/site-header';
import { DataTable, DataView, EmptyState, PageHeader, Pager } from '@/components/data-view';
import { useAuth } from '@/components/providers/auth-provider';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { appointmentsApi, documentsApi, paymentsApi } from '@/lib/api';
import type { Appointment, Document } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { formatDate, formatDateTime, formatMoney, humanize, saveFile } from '@/lib/utils/format';
import { useFields } from '@/lib/hooks/use-fields';
import { useT } from '@/lib/i18n/use-t';

const PER_PAGE = 10;
const SHORT_LIST = 5;
const DAY = 24 * 60 * 60 * 1000;

export default function UserDashboard() {
  const t = useT();
  const { user, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !user) router.push('/login');
  }, [user, isLoading, router]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label={t('Loading')}>
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
        <PageHeader title={t('Welcome back, {firstName}', { firstName: user.firstName })} description={t('Your appointments, payments and documents')}>
          <LinkButton href={user.consultant ? '/consultant/dashboard' : '/consultant/onboarding'}>
            {user.consultant ? t('Consultant area') : t('Become a consultant')}
          </LinkButton>
          <Button asChild>
            <Link href="/consultants">{t('Browse consultants')}</Link>
          </Button>
        </PageHeader>

        <Tabs defaultValue="appointments">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="appointments">
              <Calendar className="mr-2 hidden h-4 w-4 sm:block" />
              {t('Appointments')}
            </TabsTrigger>
            <TabsTrigger value="payments">
              <CreditCard className="mr-2 hidden h-4 w-4 sm:block" />
              {t('Payments')}
            </TabsTrigger>
            <TabsTrigger value="documents">
              <FileText className="mr-2 hidden h-4 w-4 sm:block" />
              {t('Documents')}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="appointments" className="mt-6">
            <Appointments />
          </TabsContent>
          <TabsContent value="payments" className="mt-6">
            <Payments />
          </TabsContent>
          <TabsContent value="documents" className="mt-6">
            <Documents />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function LinkButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button asChild variant="outline">
      <Link href={href}>{children}</Link>
    </Button>
  );
}

function Appointments() {
  const t = useT();
  const query = useQuery({
    queryKey: ['my-appointments', 'dashboard'],
    queryFn: async () => {
      const [upcoming, past] = await Promise.all([
        appointmentsApi.findAll({
          status: 'PENDING,CONFIRMED,RESCHEDULED,IN_PROGRESS',
          // One that has started stays here until it is marked as finished, within a day.
          fromDate: new Date(Date.now() - DAY).toISOString(),
          limit: SHORT_LIST,
        }),
        appointmentsApi.findAll({ status: 'COMPLETED,CANCELLED,NO_SHOW', limit: SHORT_LIST }),
      ]);
      return { upcoming, past };
    },
  });

  return (
    <DataView query={query}>
      {({ upcoming, past }) =>
        upcoming.total + past.total === 0 ? (
          <Card>
            <EmptyState title={t('No appointments yet')}>
              {t.rich('<1>Find a consultant</1> to book your first one.', [<Link href="/consultants" className="text-primary underline" />])}
            </EmptyState>
          </Card>
        ) : (
          <div className="space-y-6">
            <AppointmentList title={t('Upcoming')} empty={t('Nothing coming up.')} items={upcoming.items} />
            {past.total > 0 && <AppointmentList title={t('Past')} empty="" items={past.items} />}
            <LinkButton href="/appointments">{t('View all appointments')}</LinkButton>
          </div>
        )
      }
    </DataView>
  );
}

function AppointmentList({ title, empty, items }: { title: string; empty: string; items: Appointment[] }) {
  const t = useT();
  const { nameOf } = useFields();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 && <p className="text-sm text-muted-foreground">{empty}</p>}
        <ul className="divide-y">
          {items.map((appointment) => (
            <li key={appointment.id} className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center">
              <div>
                <p className="font-medium">{appointment.consultant.displayName}</p>
                <p className="text-sm text-muted-foreground">
                  {t('{domain}, {scheduledAt}, {durationMinutes} min', { domain: nameOf(appointment.consultant.domain), scheduledAt: formatDateTime(appointment.scheduledAt), durationMinutes: appointment.durationMinutes })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium">{formatMoney(appointment.price, appointment.currency)}</span>
                <StatusBadge status={appointment.status} />
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={`/appointments/${appointment.id}`}
                    aria-label={t('Details of {displayName}, {scheduledAt}', { displayName: appointment.consultant.displayName, scheduledAt: formatDateTime(appointment.scheduledAt) })}
                  >
                    {t('Details')}
                  </Link>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Payments() {
  const t = useT();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['my-payments', page],
    queryFn: () => paymentsApi.myPayments({ page, limit: PER_PAGE }),
    placeholderData: keepPreviousData,
  });

  return (
    <Card>
      <DataView query={query}>
        {({ items, totalPages }) =>
          items.length === 0 ? (
            <EmptyState title={t('No payments yet')}>{t('What you pay for consultations appears here.')}</EmptyState>
          ) : (
            <>
              <DataTable head={[t('Date'), t('For'), t('Paid with'), t('Amount'), t('Status')]}>
                {items.map((payment) => {
                  const consultant = payment.appointment?.consultant.user;
                  return (
                    <tr key={payment.id}>
                      <td className="whitespace-nowrap">{formatDate(payment.createdAt)}</td>
                      <td>
                        {consultant && payment.appointmentId ? (
                          <Link href={`/appointments/${payment.appointmentId}`} className="text-primary hover:underline">
                            {consultant.firstName} {consultant.lastName}
                          </Link>
                        ) : (
                          t('Payment')
                        )}
                        <div className="text-xs text-muted-foreground">
                          {payment.appointment?.bookingReference ?? payment.paymentReference}
                        </div>
                      </td>
                      <td>{t(humanize(payment.paymentGateway))}</td>
                      <td className="whitespace-nowrap">
                        {formatMoney(payment.amount, payment.currency)}
                        {Number(payment.refundedAmount) > 0 && (
                          <div className="text-xs text-muted-foreground">
                            {t('{refundedAmount} refunded', { refundedAmount: formatMoney(payment.refundedAmount, payment.currency) })}
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={payment.status} label={payment.status === 'SUCCEEDED' ? t('Paid') : undefined} />
                      </td>
                    </tr>
                  );
                })}
              </DataTable>
              <Pager page={page} totalPages={totalPages} onChange={setPage} />
            </>
          )
        }
      </DataView>
    </Card>
  );
}

function Documents() {
  const t = useT();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['my-documents', page],
    queryFn: () => documentsApi.list({ page, limit: PER_PAGE }),
    placeholderData: keepPreviousData,
  });
  const download = useAction(async ({ id, name, mimeType }: Document) =>
    saveFile(await documentsApi.download(id), mimeType, name),
  );

  return (
    <div className="space-y-6">
      <Card>
        <DataView query={query}>
          {({ items, totalPages }) =>
            items.length === 0 ? (
              <EmptyState title={t('No documents yet')}>{t('Files you upload or that are shared with you appear here.')}</EmptyState>
            ) : (
              <>
                <DataTable head={[t('Name'), t('Added'), t('Size'), '']}>
                  {items.map((document) => (
                    <tr key={document.id}>
                      <td className="break-all">
                        {document.name}
                        {!document.isOwner && (
                          <div className="text-xs text-muted-foreground">{t('Shared by {ownerName}', { ownerName: document.ownerName })}</div>
                        )}
                      </td>
                      <td className="whitespace-nowrap">{formatDate(document.createdAt)}</td>
                      <td className="whitespace-nowrap">{t('{size} KB', { size: Math.max(1, Math.round(document.sizeBytes / 1024)) })}</td>
                      <td className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={t('Download {name}', { name: document.name })}
                          disabled={!document.canDownload || download.isPending}
                          onClick={() => download.mutate(document)}
                        >
                          {t('Download')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </DataTable>
                <Pager page={page} totalPages={totalPages} onChange={setPage} />
              </>
            )
          }
        </DataView>
      </Card>
      <LinkButton href="/documents">{t('Upload and manage documents')}</LinkButton>
    </div>
  );
}
