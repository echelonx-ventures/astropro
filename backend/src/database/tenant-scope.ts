import { AsyncLocalStorage } from 'async_hooks';

/** The first tenant: the platform's own site, where its staff and everybody who manages tenants sign in. */
export const MAIN_TENANT_ID = '00000000-0000-4000-8000-000000000001';

export interface TenantScope {
  tenantId: string;
  /** Where the visitors of this tenant are, for links in messages. Without it, the platform's own address. */
  siteUrl?: string;
}

/** Only for tenant-scope.testing.ts. */
export const storage = new AsyncLocalStorage<TenantScope>();

/** Everything that `work` does, also later on, belongs to this tenant. */
export const runInTenant = <T>(scope: TenantScope, work: () => T): T => storage.run({ ...scope }, work);

/** Fails rather than guesses: without a tenant nothing may be read or written. */
export function currentScope(): TenantScope {
  const scope = storage.getStore();
  if (!scope) throw new Error('No tenant is set. Use runInTenant, or prisma.platform for the platform itself');
  return scope;
}

export const currentTenantId = () => currentScope().tenantId;

/** For somebody who manages a tenant from the main site; see ActingTenantGuard. */
export function switchTenant(scope: TenantScope): void {
  Object.assign(currentScope(), { siteUrl: undefined }, scope);
}
