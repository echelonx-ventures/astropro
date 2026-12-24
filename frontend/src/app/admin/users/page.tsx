'use client';

import { useState } from 'react';
import { AdminList, Person } from '@/components/admin/admin-list';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { adminApi } from '@/lib/api';
import type { AdminUser } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { useStaff } from '@/lib/hooks/use-staff';
import { formatDate, humanize } from '@/lib/utils/format';
import { useFields } from '@/lib/hooks/use-fields';

export default function UsersPage() {
  const { nameOf } = useFields();
  const { me, isSuperAdmin, mayChange, mayDeleteAccounts } = useStaff();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const setStatus = useAction(
    ({ id, status, reason }: { id: string; status: 'ACTIVE' | 'SUSPENDED'; reason?: string }) =>
      adminApi.setUserStatus(id, status, reason),
    { success: 'Saved' },
  );
  const remove = useAction(adminApi.deleteUser, { success: 'Account deleted' });

  /** The same rules as on the server, so nobody is offered what would be refused. */
  const canManage = (user: AdminUser) =>
    mayChange('customers') &&
    user.id !== me?.id &&
    user.status !== 'DELETED' &&
    user.role !== 'SUPER_ADMIN' &&
    (user.role !== 'ADMIN' || isSuperAdmin);

  return (
    <>
      <AdminList
        name="users"
        title="Users"
        searchHint="Search by name or email"
        filters={[
          { name: 'role', all: 'All roles', values: ['USER', 'CONSULTANT', 'ADMIN', 'SUPER_ADMIN'] },
          { name: 'status', all: 'All statuses', values: ['ACTIVE', 'SUSPENDED', 'DELETED'] },
        ]}
        load={adminApi.listUsers}
        head={['Person', 'Role', 'Status', 'Two-step login', 'Joined', 'Last login', '']}
        row={(user) => (
          <>
            <td>
              <Person user={user} />
            </td>
            <td>
              {humanize(user.role)}
              {user.consultant && (
                <div className="text-muted-foreground">
                  {nameOf(user.consultant.domain)}, {user.consultant.verificationStatus.toLowerCase()}
                </div>
              )}
            </td>
            <td>
              <StatusBadge status={user.status} />
            </td>
            <td>{user.twoFactorEnabled ? 'On' : 'Off'}</td>
            <td className="whitespace-nowrap">{formatDate(user.createdAt)}</td>
            <td className="whitespace-nowrap">{user.lastLoginAt ? formatDate(user.lastLoginAt) : 'Never'}</td>
            <td>
              {canManage(user) && (
                <div className="flex gap-2">
                  {user.status === 'ACTIVE' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setConfirmation({
                          title: `Suspend ${user.firstName} ${user.lastName}?`,
                          description:
                            'They are signed out at once and cannot sign in. Appointments they have are not cancelled.',
                          confirm: 'Suspend',
                          destructive: true,
                          text: { label: 'Reason, for the audit log (optional)' },
                          run: (reason) => setStatus.mutateAsync({ id: user.id, status: 'SUSPENDED', reason }),
                        })
                      }
                    >
                      Suspend
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={setStatus.isPending}
                      onClick={() => setStatus.mutate({ id: user.id, status: 'ACTIVE' })}
                    >
                      Reactivate
                    </Button>
                  )}
                  {mayDeleteAccounts && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setConfirmation({
                          title: `Delete the account of ${user.firstName} ${user.lastName}?`,
                          description: `${user.email} is closed for good and cannot be reopened. Payments and past appointments are kept.`,
                          confirm: 'Delete account',
                          destructive: true,
                          run: () => remove.mutateAsync(user.id),
                        })
                      }
                    >
                      Delete
                    </Button>
                  )}
                </div>
              )}
            </td>
          </>
        )}
      />
      <ConfirmDialog request={confirmation} onClose={() => setConfirmation(null)} />
    </>
  );
}
