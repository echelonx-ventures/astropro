'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Calendar, CreditCard, FileText, Loader2, LogOut } from 'lucide-react';
import { DataTable, DataView, EmptyState, PageHeader, Pager } from '@/components/data-view';
import { useAuth } from '@/components/providers/auth-provider';
import { StatusBadge } from '@/components/status-badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { NotificationBell } from '@/components/ui/notification-bell';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { appointmentsApi, documentsApi, paymentsApi } from '@/lib/api';
import type { Appointment, Document } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { formatDate, formatDateTime, formatMoney, humanize, saveFile } from '@/lib/utils/format';

const PER_PAGE = 10;
const SHORT_LIST = 5;
const DAY = 24 * 60 * 60 * 1000;

export default function UserDashboard() {
  const { user, isLoading, logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !user) router.push('/login');
  }, [user, isLoading, router]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <Link href="/" className="text-lg font-semibold">
            Consultancy Platform
          </Link>
          <div className="flex items-center gap-3">
            <NotificationBell />
            <Avatar className="h-8 w-8">
              <AvatarImage src={user.avatarUrl || undefined} alt="" />
              <AvatarFallback>
                {user.firstName[0]}
                {user.lastName[0]}
              </AvatarFallback>
            </Avatar>
            <span className="hidden text-sm font-medium sm:block">
              {user.firstName} {user.lastName}
            </span>
            <Button variant="ghost" size="icon" aria-label="Log out" onClick={logout}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
        <PageHeader title={`Welcome back, ${user.firstName}`} description="Your appointments, payments and documents">
          <LinkButton href="/messages">Messages</LinkButton>
          <LinkButton href="/settings">Settings</LinkButton>
          <LinkButton href={user.consultant ? '/consultant/dashboard' : '/consultant/onboarding'}>
            {user.consultant ? 'Consultant area' : 'Become a consultant'}
          </LinkButton>
          <Button asChild>
            <Link href="/consultants">Browse consultants</Link>
          </Button>
        </PageHeader>

        <Tabs defaultValue="appointments">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="appointments">
              <Calendar className="mr-2 hidden h-4 w-4 sm:block" />
              Appointments
            </TabsTrigger>
            <TabsTrigger value="payments">
              <CreditCard className="mr-2 hidden h-4 w-4 sm:block" />
              Payments
            </TabsTrigger>
            <TabsTrigger value="documents">
              <FileText className="mr-2 hidden h-4 w-4 sm:block" />
              Documents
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
            <EmptyState title="No appointments yet">
              <Link href="/consultants" className="text-primary underline">
                Find a consultant
              </Link>{' '}
              to book your first one.
            </EmptyState>
          </Card>
        ) : (
          <div className="space-y-6">
            <AppointmentList title="Upcoming" empty="Nothing coming up." items={upcoming.items} />
            {past.total > 0 && <AppointmentList title="Past" empty="" items={past.items} />}
            <LinkButton href="/appointments">View all appointments</LinkButton>
          </div>
        )
      }
    </DataView>
  );
}

function AppointmentList({ title, empty, items }: { title: string; empty: string; items: Appointment[] }) {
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
                  {humanize(appointment.consultant.domain)}, {formatDateTime(appointment.scheduledAt)},{' '}
                  {appointment.durationMinutes} min
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium">{formatMoney(appointment.price, appointment.currency)}</span>
                <StatusBadge status={appointment.status} />
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={`/appointments/${appointment.id}`}
                    aria-label={`Details of ${appointment.consultant.displayName}, ${formatDateTime(appointment.scheduledAt)}`}
                  >
                    Details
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
            <EmptyState title="No payments yet">What you pay for consultations appears here.</EmptyState>
          ) : (
            <>
              <DataTable head={['Date', 'For', 'Paid with', 'Amount', 'Status']}>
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
                          'Payment'
                        )}
                        <div className="text-xs text-muted-foreground">
                          {payment.appointment?.bookingReference ?? payment.paymentReference}
                        </div>
                      </td>
                      <td>{humanize(payment.paymentGateway)}</td>
                      <td className="whitespace-nowrap">
                        {formatMoney(payment.amount, payment.currency)}
                        {Number(payment.refundedAmount) > 0 && (
                          <div className="text-xs text-muted-foreground">
                            {formatMoney(payment.refundedAmount, payment.currency)} refunded
                          </div>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={payment.status} label={payment.status === 'SUCCEEDED' ? 'Paid' : undefined} />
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
              <EmptyState title="No documents yet">Files you upload or that are shared with you appear here.</EmptyState>
            ) : (
              <>
                <DataTable head={['Name', 'Added', 'Size', '']}>
                  {items.map((document) => (
                    <tr key={document.id}>
                      <td className="break-all">
                        {document.name}
                        {!document.isOwner && (
                          <div className="text-xs text-muted-foreground">Shared by {document.ownerName}</div>
                        )}
                      </td>
                      <td className="whitespace-nowrap">{formatDate(document.createdAt)}</td>
                      <td className="whitespace-nowrap">{Math.max(1, Math.round(document.sizeBytes / 1024))} KB</td>
                      <td className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Download ${document.name}`}
                          disabled={!document.canDownload || download.isPending}
                          onClick={() => download.mutate(document)}
                        >
                          Download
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
      <LinkButton href="/documents">Upload and manage documents</LinkButton>
    </div>
  );
}
