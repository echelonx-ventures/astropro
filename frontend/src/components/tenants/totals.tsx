'use client';

import { useQuery } from '@tanstack/react-query';
import { DataTable, DataView } from '@/components/data-view';
import { tenantsApi } from '@/lib/api';
import type { Tenant } from '@/lib/api/tenants';
import { formatMoney } from '@/lib/utils/format';

export function Totals({ tenant }: { tenant: Tenant }) {
  const query = useQuery({ queryKey: ['tenant', tenant.id, 'totals'], queryFn: () => tenantsApi.totals(tenant.id) });
  return (
    <DataView query={query}>
      {({ items }) => (
        <DataTable head={['Tenant', 'Accounts', 'Consultants', 'Bookings', 'Payments received']}>
          {items.map(({ id, name, accounts, consultants, bookings, received }) => (
            <tr key={id}>
              <td className="font-medium">{name}</td>
              <td>{accounts}</td>
              <td>{consultants}</td>
              <td>{bookings}</td>
              <td>{received.map(({ currency, amount }) => formatMoney(amount, currency)).join(', ') || 'None'}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </DataView>
  );
}
