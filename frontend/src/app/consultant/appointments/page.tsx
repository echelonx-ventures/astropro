'use client';

import { useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DataTable, DataView, EmptyState, FilterSelect, PageHeader, Pager } from '@/components/data-view';
import { StatusBadge } from '@/components/status-badge';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { consultantsApi } from '@/lib/api';
import { useDebounced } from '@/lib/hooks/use-debounced';
import { formatDateTime, formatMoney } from '@/lib/utils/format';
import { mark } from '@/lib/i18n/translate';
import { useT } from '@/lib/i18n/use-t';

const VIEWS = [
  { value: 'upcoming', label: mark('Upcoming') },
  { value: '', label: mark('All') },
  { value: 'PENDING', label: mark('Waiting for payment') },
  { value: 'CONFIRMED', label: mark('Confirmed') },
  { value: 'COMPLETED', label: mark('Completed') },
  { value: 'CANCELLED', label: mark('Cancelled') },
  { value: 'NO_SHOW', label: mark('No show') },
];

export default function ConsultantAppointmentsPage() {
  const t = useT();
  const [view, setView] = useState('upcoming');
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebounced(text.trim());

  const query = useQuery({
    queryKey: ['consultant', 'appointments', { view, search, page }],
    queryFn: () =>
      consultantsApi.getAppointments({
        page,
        search,
        ...(view === 'upcoming'
          ? { status: 'PENDING,CONFIRMED,RESCHEDULED', fromDate: new Date().toISOString() }
          : { status: view }),
      }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader title={t('Appointments')} description={t('Times are shown in your own timezone.')} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          aria-label={t('Search appointments')}
          placeholder={t('Search by name, email or reference')}
          maxLength={100}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setPage(1);
          }}
        />
        <FilterSelect
          label={t('Show')}
          value={view}
          options={VIEWS}
          onChange={(value) => {
            setView(value);
            setPage(1);
          }}
        />
      </div>
      <Card>
        <DataView query={query}>
          {({ items, totalPages }) =>
            items.length === 0 ? (
              <EmptyState title={t('No appointments here')} />
            ) : (
              <>
                <DataTable head={[t('When'), t('Customer'), t('Reference'), t('Price'), t('Status'), '']}>
                  {items.map((appointment) => (
                    <tr key={appointment.id}>
                      <td className="whitespace-nowrap">
                        {formatDateTime(appointment.scheduledAt)}
                        <div className="text-muted-foreground">{t('{durationMinutes} min', { durationMinutes: appointment.durationMinutes })}</div>
                      </td>
                      <td>
                        {appointment.user.firstName} {appointment.user.lastName}
                        <div className="text-muted-foreground">{appointment.user.email}</div>
                      </td>
                      <td>{appointment.bookingReference}</td>
                      <td>{formatMoney(appointment.amountCharged, appointment.currency)}</td>
                      <td>
                        <StatusBadge status={appointment.status} />
                      </td>
                      <td>
                        <Link
                          href={`/consultant/appointments/${appointment.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {t('Open')}
                        </Link>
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
    </div>
  );
}
