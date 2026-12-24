import { createContext, useContext } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import type { DataAreaId, Tenant } from '@/lib/api/tenants';

/** Set around the staff pages when they show the data of a tenant. */
export const ManagedTenant = createContext<Tenant | null>(null);

const FOR_EVERY_ADMIN: DataAreaId[] = ['customers', 'consultants'];

/** What to offer on the staff pages. The server checks it again. */
export function useStaff() {
  const { user } = useAuth();
  const tenant = useContext(ManagedTenant);
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const mayChange = (area: DataAreaId) => (tenant ? tenant.can[area].level === 'CHANGE' : isSuperAdmin || FOR_EVERY_ADMIN.includes(area));
  return {
    me: user,
    isSuperAdmin,
    base: tenant ? `/tenants/${tenant.id}/manage` : '/admin',
    mayChange,
    mayDeleteAccounts: tenant ? mayChange('customers') : isSuperAdmin,
  };
}
