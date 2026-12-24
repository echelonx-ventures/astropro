'use client';

import { useState, type FormEvent } from 'react';
import { SELECT } from '@/components/tenants/country-picker';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/components/providers/auth-provider';
import { tenantsApi } from '@/lib/api';
import type { AreaId, Level, Tenant, TenantMember, TenantRole } from '@/lib/api/tenants';
import { useAction } from '@/lib/hooks/use-action';
import { isAtLeast, LEVEL_NAMES } from '@/lib/tenants';
import { formatDate } from '@/lib/utils/format';

const ROLES: Record<TenantRole, string> = { OWNER: 'Owner', ADMIN: 'Admin' };
type PeopleData = NonNullable<Tenant['people']>;

export function People({ tenant, people }: { tenant: Tenant; people: PeopleData }) {
  const [request, setRequest] = useState<Confirmation | null>(null);
  const remove = useAction((memberId: string) => tenantsApi.removeMember(tenant.id, memberId), { success: 'Removed' });
  const withdraw = useAction((invitationId: string) => tenantsApi.withdraw(tenant.id, invitationId), { success: 'Invitation withdrawn' });
  const mayChange = (role: TenantRole) => (role === 'OWNER' ? tenant.managesFromAbove : tenant.can.staff.level === 'CHANGE');

  return (
    <div className="space-y-6">
      {(mayChange('OWNER') || mayChange('ADMIN')) && <Invite tenant={tenant} roles={(['OWNER', 'ADMIN'] as const).filter(mayChange)} />}
      <ul className="space-y-4">
        {people.members.map((member) => (
          <li key={member.id}>
            <Card>
              <CardContent className="space-y-4 pt-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {member.firstName} {member.lastName}, {ROLES[member.role]}
                    </p>
                    <p className="break-all text-sm text-muted-foreground">{member.email}</p>
                    {!member.twoFactorEnabled && <p className="text-sm">Has not turned on two-factor authentication yet, so cannot manage anything.</p>}
                  </div>
                  {mayChange(member.role) && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setRequest({
                          title: `Remove ${member.firstName} ${member.lastName}?`,
                          description: 'They lose access to this tenant at once. Their own account stays.',
                          confirm: 'Remove',
                          destructive: true,
                          run: () => remove.mutateAsync(member.id),
                        })
                      }
                    >
                      Remove
                    </Button>
                  )}
                </div>
                {member.permissions && <AdminPermissions tenant={tenant} member={member} mayGive={people.mayGive} />}
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      {people.members.length === 0 && <p className="text-muted-foreground">Nobody belongs to this tenant yet.</p>}
      {people.invitations.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Waiting for an answer</h2>
          <ul className="divide-y rounded-lg border">
            {people.invitations.map(({ id, email, role, expiresAt }) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span className="break-all">
                  {email}, {ROLES[role]}, until {formatDate(expiresAt)}
                </span>
                {mayChange(role) && (
                  <Button variant="outline" size="sm" disabled={withdraw.isPending} onClick={() => withdraw.mutate(id)}>
                    Withdraw<span className="sr-only"> the invitation for {email}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <ConfirmDialog request={request} onClose={() => setRequest(null)} />
    </div>
  );
}

function Invite({ tenant, roles }: { tenant: Tenant; roles: TenantRole[] }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState(roles[0]);
  const invite = useAction(() => tenantsApi.invite(tenant.id, email, role), {
    success: ({ emailed }) => (emailed ? 'Invitation sent' : 'Invitation saved, but no email was sent. Tell them to sign in and open "/tenants".'),
    onSuccess: () => setEmail(''),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    invite.mutate(undefined);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Invite somebody</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-wrap items-end gap-4">
          <div className="min-w-0 flex-1 basis-60 space-y-2">
            <Label htmlFor="invite-email">Email</Label>
            <Input id="invite-email" type="email" required maxLength={255} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="basis-40 space-y-2">
            <Label htmlFor="invite-role">As</Label>
            <select id="invite-role" className={SELECT} value={role} onChange={(e) => setRole(e.target.value as TenantRole)}>
              {roles.map((item) => (
                <option key={item} value={item}>
                  {ROLES[item]}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" disabled={invite.isPending}>
            Invite
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function AdminPermissions({ tenant, member, mayGive }: { tenant: Tenant; member: TenantMember; mayGive: PeopleData['mayGive'] }) {
  const { user } = useAuth();
  const set = useAction(({ area, level }: { area: AreaId; level: Level }) => tenantsApi.setMemberPermission(tenant.id, member.id, area, level), {
    success: 'Permission saved',
  });
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {tenant.areas.filter((area) => !area.isForWholeTenant).map(({ id, label, levels }) => {
        const limit = mayGive[id];
        const fieldId = `${member.id}-${id}`;
        return (
          <div key={id} className="space-y-1">
            <Label htmlFor={fieldId}>{label}</Label>
            <select
              id={fieldId}
              className={SELECT}
              value={member.permissions?.[id] ?? 'HIDDEN'}
              disabled={!limit.canDelegate || set.isPending || member.email === user?.email}
              onChange={(e) => set.mutate({ area: id, level: e.target.value as Level })}
            >
              {levels.map((level) => (
                <option key={level} value={level} disabled={!isAtLeast(limit.level, level)}>
                  {LEVEL_NAMES[level]}
                </option>
              ))}
            </select>
          </div>
        );
      })}
    </div>
  );
}
