import { Banknote, CreditCard, FileText, LayoutDashboard, ScrollText, UserCheck, Users } from 'lucide-react';
import type { DataAreaId } from '@/lib/api/tenants';

/** The staff pages that exist for the main site and for every tenant. */
export const STAFF_PAGES = [
  { name: 'Overview', path: '', icon: LayoutDashboard, area: 'reports' },
  { name: 'Applications', path: '/applications', icon: UserCheck, area: 'consultants' },
  { name: 'Documents', path: '/kyc', icon: FileText, area: 'consultants' },
  { name: 'Users', path: '/users', icon: Users, area: 'customers' },
  { name: 'Payments', path: '/payments', icon: CreditCard, area: 'payments' },
  { name: 'Payouts', path: '/payouts', icon: Banknote, area: 'payouts' },
  { name: 'Audit log', path: '/audit', icon: ScrollText, area: 'activity' },
] satisfies Array<{ name: string; path: string; icon: unknown; area: DataAreaId }>;
