/**
 * The tenant whose data the page at this address is about. It is part of the
 * address, so that two tabs can work in two tenants without mixing them up.
 * The server decides whether that is allowed.
 */
export const managedTenantId = (pathname: string): string | null => /^\/tenants\/([0-9a-f-]{36})\/manage(\/|$)/.exec(pathname)?.[1] ?? null;

/** Only these requests are about the tenant; the others are about the person who is signed in. */
const isAboutTenant = (endpoint: string) => /^\/admin\/|^\/consultants\/(pending|[^/]+\/(verify|reject))\b/.test(endpoint);

export function tenantHeader(endpoint: string): Record<string, string> {
  const id = typeof window === 'undefined' ? null : managedTenantId(window.location.pathname);
  return id && isAboutTenant(endpoint) ? { 'X-Tenant': id } : {};
}
