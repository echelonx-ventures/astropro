'use client';

import { useState } from 'react';
import { CountryPicker, SELECT } from '@/components/tenants/country-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tenantsApi } from '@/lib/api';
import type { Area, Limits, Permission, Tenant, TenantPermission } from '@/lib/api/tenants';
import { currencyName } from '@/lib/currencies';
import { languageName } from '@/lib/tenants';
import { useAction } from '@/lib/hooks/use-action';
import { countryName, isAtLeast, levelName } from '@/lib/tenants';

export function Permissions({ tenant, permissions }: { tenant: Tenant; permissions: TenantPermission[] }) {
  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-muted-foreground">
        What the Owners of this tenant may do. A tenant never has more than the ones above it, so taking something away here also takes it from
        every tenant below.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {tenant.areas.map((area) => {
          const permission = permissions.find((item) => item.area === area.id)!;
          // Starts again when it was changed on the server.
          return <AreaForm key={JSON.stringify(permission)} tenant={tenant} area={area} permission={permission} />;
        })}
      </div>
    </div>
  );
}

/** An official code in words. */
export const nameIn = (of: Area['limits'][number]['of'], code: string) =>
  of === 'currencies' ? currencyName(code) : of === 'languages' ? languageName(code) : countryName(code);

const same = (a: object, b: object) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

const describeLimits = (area: Area, { limits }: Permission) =>
  area.limits
    .filter(({ key }) => limits[key] !== undefined)
    .map(({ key, label, of }) => {
      const value = limits[key];
      return `${label}: ${Array.isArray(value) ? value.map((code) => nameIn(of, code)).join(', ') || 'none' : value}`;
    });

function AreaForm({ tenant, area, permission }: { tenant: Tenant; area: Area; permission: TenantPermission }) {
  const { level, limits, canDelegate, isLocked, effective, mayGive } = permission;
  const [value, setValue] = useState({ level, limits, canDelegate, isLocked });
  const save = useAction(() => tenantsApi.setPermission(tenant.id, area.id, value), { success: 'Permission saved' });
  const isFixed = !tenant.isSuperAdmin && (isLocked || !mayGive.canDelegate);
  const isChanged = !same(value.limits, limits) || value.level !== level || value.canDelegate !== canDelegate || value.isLocked !== isLocked;
  const isCut = effective.level !== level || !same(effective.limits, limits) || effective.canDelegate !== canDelegate;

  const setLimit = (key: string, limit: Limits[string] | undefined) => {
    const { [key]: _, ...others } = value.limits;
    setValue({ ...value, limits: limit === undefined ? others : { ...others, [key]: limit } });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">{area.label}</CardTitle>
        <CardDescription>{area.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <fieldset disabled={isFixed} className="space-y-4">
          <legend className="sr-only">{area.label}</legend>
          <div className="space-y-2">
            <Label htmlFor={`${area.id}-level`}>Allowed</Label>
            <select
              id={`${area.id}-level`}
              className={SELECT}
              value={value.level}
              onChange={(e) => setValue({ ...value, level: e.target.value as Permission['level'] })}
            >
              {area.levels.map((item) => (
                <option key={item} value={item} disabled={!isAtLeast(mayGive.level, item)}>
                  {levelName(item, area)}
                </option>
              ))}
            </select>
          </div>
          {value.level !== 'HIDDEN' &&
            area.limits.map(({ key, label, kind, of, options }) => {
              const id = `${area.id}-${key}`;
              const limit = value.limits[key];
              const above = mayGive.limits[key];
              return kind === 'max' ? (
                <div key={key} className="space-y-2">
                  <Label htmlFor={id}>{label}</Label>
                  <Input
                    id={id}
                    type="number"
                    min={0}
                    max={typeof above === 'number' ? above : 1_000_000}
                    placeholder={typeof above === 'number' ? `${above} (from above)` : 'No limit'}
                    value={typeof limit === 'number' ? limit : ''}
                    onChange={(e) => setLimit(key, e.target.value === '' ? undefined : Number(e.target.value))}
                  />
                </div>
              ) : (
                <div key={key} className="space-y-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={limit !== undefined} onChange={(e) => setLimit(key, e.target.checked ? [] : undefined)} />
                    Limit to some {of ?? 'countries'}
                  </label>
                  {Array.isArray(limit) && (
                    <CountryPicker id={id} label={label} options={options} of={of} value={limit} allowed={Array.isArray(above) ? above : undefined} disabled={isFixed} onChange={(list) => setLimit(key, list)} />
                  )}
                </div>
              );
            })}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={value.canDelegate} onChange={(e) => setValue({ ...value, canDelegate: e.target.checked })} />
            {area.isForWholeTenant ? 'May pass this on to tenants below' : 'May pass this on to its Admins and to tenants below'}
          </label>
          {tenant.isSuperAdmin && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={value.isLocked} onChange={(e) => setValue({ ...value, isLocked: e.target.checked })} />
              Locked: only the Super Admin can change this
            </label>
          )}
          {isCut && (
            <p className="text-sm">
              Limited from above. In effect now: {[levelName(effective.level, area), ...describeLimits(area, effective)].join('; ')}
              {canDelegate && !effective.canDelegate && '; may not pass it on'}.
            </p>
          )}
          {isFixed ? (
            <p className="text-sm text-muted-foreground">{isLocked ? 'Locked by the Super Admin.' : 'You may not pass this on.'}</p>
          ) : (
            <Button size="sm" disabled={!isChanged || save.isPending} onClick={() => save.mutate(undefined)}>
              Save<span className="sr-only"> {area.label}</span>
            </Button>
          )}
        </fieldset>
      </CardContent>
    </Card>
  );
}
