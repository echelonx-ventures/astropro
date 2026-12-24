'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { DataTable, DataView, EmptyState, PageHeader, StatCard } from '@/components/data-view';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import { useStaff } from '@/lib/hooks/use-staff';
import { formatMoney } from '@/lib/utils/format';

export default function AdminOverviewPage() {
  const { base } = useStaff();
  const query = useQuery({ queryKey: ['admin', 'overview'], queryFn: adminApi.getOverview });

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" />
      <DataView query={query}>
        {({ users, consultants, appointments, payments, payouts, pendingDocuments, revenue }) => {
          const tasks = [
            { href: '/applications', label: 'consultant applications to review', count: consultants.pending ?? 0 },
            { href: '/kyc', label: 'documents to check', count: pendingDocuments },
            { href: '/payouts?status=REQUESTED', label: 'payouts to approve', count: payouts.requested ?? 0 },
            { href: '/payouts?status=PROCESSING', label: 'approved payouts to transfer', count: payouts.processing ?? 0 },
            { href: '/payments', label: 'refunds not confirmed by the gateway yet', count: payments.refundsOwed },
          ].filter((task) => task.count > 0);
          return (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>To do</CardTitle>
                </CardHeader>
                {tasks.length === 0 ? (
                  <EmptyState title="Nothing is waiting" />
                ) : (
                  <ul className="divide-y border-t">
                    {tasks.map((task) => (
                      <li key={task.label}>
                        <Link href={`${base}${task.href}`} className="flex items-center gap-3 px-6 py-3 text-sm hover:bg-accent/50">
                          <span className="min-w-8 text-lg font-bold">{task.count}</span> {task.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label="Users" value={users.total} hint={`${users.active ?? 0} active, ${users.suspended ?? 0} suspended`} />
                <StatCard
                  label="Consultants"
                  value={consultants.verified ?? 0}
                  hint={`approved, of ${consultants.total} who applied`}
                />
                <StatCard label="Appointments today" value={appointments.today} hint={`${appointments.total} in total`} />
                <StatCard
                  label="Completed appointments"
                  value={appointments.completed ?? 0}
                  hint={`${appointments.cancelled ?? 0} cancelled, ${appointments.no_show ?? 0} no-shows`}
                />
              </div>

              <Card>
                <CardHeader>
                  <CardTitle>Revenue, without refunds</CardTitle>
                </CardHeader>
                {revenue.length === 0 ? (
                  <EmptyState title="No payments yet" />
                ) : (
                  <DataTable head={['Currency', 'This month', 'Last month', 'All time', 'Platform fees', "Consultants' share"]}>
                    {revenue.map((row) => (
                      <tr key={row.currency}>
                        <td className="font-medium">{row.currency}</td>
                        <td>{formatMoney(row.thisMonth, row.currency)}</td>
                        <td>{formatMoney(row.lastMonth, row.currency)}</td>
                        <td>{formatMoney(row.total, row.currency)}</td>
                        <td>{formatMoney(row.platformFees, row.currency)}</td>
                        <td>{formatMoney(row.consultantEarnings, row.currency)}</td>
                      </tr>
                    ))}
                  </DataTable>
                )}
              </Card>
            </>
          );
        }}
      </DataView>
    </div>
  );
}
