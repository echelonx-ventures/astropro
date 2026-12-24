'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { DataView, EmptyState, PageHeader, StatCard } from '@/components/data-view';
import { useAuth } from '@/components/providers/auth-provider';
import { StatusBadge } from '@/components/status-badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { consultantsApi } from '@/lib/api';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useAction } from '@/lib/hooks/use-action';
import { formatDate, formatDateTime, formatMoney, saveFile } from '@/lib/utils/format';
import { useT } from '@/lib/i18n/use-t';

export default function ConsultantDashboardPage() {
  const t = useT();
  const { user } = useAuth();
  const site = useSiteSettings();
  const currency = user?.consultant?.currency;
  const isCurrencyOff = site && currency && !site.currencies.some(({ code }) => code === currency);
  const dashboard = useQuery({ queryKey: ['consultant', 'dashboard'], queryFn: consultantsApi.getDashboard });
  const upcoming = useQuery({
    queryKey: ['consultant', 'appointments', 'next'],
    queryFn: () =>
      consultantsApi.getAppointments({
        limit: 5,
        status: 'PENDING,CONFIRMED,RESCHEDULED',
        fromDate: new Date().toISOString(),
      }),
  });

  const setAvailable = useAction(consultantsApi.setAvailable, { success: t('Saved') });
  const exportCalendar = useAction(consultantsApi.exportCalendar, {
    onSuccess: ({ content, filename }) => saveFile(content, 'text/calendar', filename),
  });

  return (
    <DataView query={dashboard}>
      {({ consultant, appointments, earnings, recentReviews }) => (
        <div className="space-y-6">
          <PageHeader title={t('Welcome back, {name}', { name: user?.firstName ?? '' })} description={t('Your consultations at a glance')}>
            <Button variant="outline" disabled={exportCalendar.isPending} onClick={() => exportCalendar.mutate(undefined)}>
              {t('Export calendar')}
            </Button>
            {consultant.verificationStatus === 'VERIFIED' && (
              <Button
                variant={consultant.isAvailable ? 'outline' : 'default'}
                disabled={setAvailable.isPending}
                onClick={() => setAvailable.mutate(!consultant.isAvailable)}
              >
                {consultant.isAvailable ? t('Pause new bookings') : t('Accept bookings again')}
              </Button>
            )}
          </PageHeader>

          {consultant.verificationStatus === 'VERIFIED' && !consultant.isAvailable && (
            <p className="rounded-lg border p-3 text-sm">{t('New bookings are paused. Appointments you already have stay as they are.')}</p>
          )}

          {isCurrencyOff && (
            <p role="alert" className="rounded-lg border border-destructive p-3 text-sm">
              {t.rich('Prices in {currency} are not offered here now, so customers cannot find or book you. <1>Choose another currency</1>', [<Link href="/consultant/schedule#price" className="underline" />], { currency })}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label={t('Upcoming')} value={appointments.upcoming} hint={t('{pending} waiting for payment', { pending: appointments.pending })} />
            <StatCard label={t('Appointments this month')} value={appointments.thisMonth} hint={t('{lastMonth} last month', { lastMonth: appointments.lastMonth })} />
            <StatCard
              label={t('Paid this month, after fees')}
              value={formatMoney(earnings.thisMonth, earnings.currency)}
              hint={t('{lastMonth} last month', { lastMonth: formatMoney(earnings.lastMonth, earnings.currency) })}
            />
            <StatCard
              label={t('Rating')}
              value={consultant.ratingCount ? consultant.ratingAvg.toFixed(1) : '–'}
              hint={t('Reviews: {ratingCount}, consultations: {totalConsultations}', { ratingCount: consultant.ratingCount, totalConsultations: consultant.totalConsultations })}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle>{t('Next appointments')}</CardTitle>
                <Link href="/consultant/appointments" className="text-sm text-primary hover:underline">
                  {t('View all')}
                </Link>
              </CardHeader>
              <CardContent className="p-0">
                <DataView query={upcoming}>
                  {({ items }) =>
                    items.length === 0 ? (
                      <EmptyState title={t('No upcoming appointments')}>
                        <Link href="/consultant/schedule" className={buttonVariants({ variant: 'outline', className: 'mt-3' })}>
                          {t('Check your hours')}
                        </Link>
                      </EmptyState>
                    ) : (
                      <ul className="divide-y border-t">
                        {items.map((appointment) => (
                          <li key={appointment.id}>
                            <Link
                              href={`/consultant/appointments/${appointment.id}`}
                              className="flex items-center justify-between gap-4 px-6 py-4 hover:bg-accent/50"
                            >
                              <div>
                                <p className="font-medium">
                                  {appointment.user.firstName} {appointment.user.lastName}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  {t('{scheduledAt}, {durationMinutes} min', { scheduledAt: formatDateTime(appointment.scheduledAt), durationMinutes: appointment.durationMinutes })}
                                </p>
                              </div>
                              <StatusBadge status={appointment.status} />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )
                  }
                </DataView>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle>{t('Recent reviews')}</CardTitle>
                <Link href="/consultant/reviews" className="text-sm text-primary hover:underline">
                  {t('View all')}
                </Link>
              </CardHeader>
              <CardContent>
                {recentReviews.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('No reviews yet.')}</p>
                ) : (
                  <ul className="space-y-4">
                    {recentReviews.slice(0, 3).map((review) => (
                      <li key={review.id} className="text-sm">
                        <p className="flex items-center justify-between font-medium">
                          {review.user.firstName} {review.user.lastName}
                          <span className="flex items-center gap-1">
                            <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" aria-hidden="true" /> {review.rating}
                          </span>
                        </p>
                        {review.comment && <p className="line-clamp-2 text-muted-foreground">{review.comment}</p>}
                        <p className="text-xs text-muted-foreground">{formatDate(review.createdAt)}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </DataView>
  );
}
