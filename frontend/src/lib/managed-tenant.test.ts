import { managedTenantId, tenantHeader } from './managed-tenant';

const ID = '3f0c1c5e-7f0b-4a53-9d6e-0d2f4a1b2c3d';

describe('the tenant a page is about', () => {
  afterEach(() => window.history.pushState({}, '', '/'));

  it('comes from the address', () => {
    expect(managedTenantId(`/tenants/${ID}/manage/users`)).toBe(ID);
    expect(managedTenantId(`/tenants/${ID}/manage`)).toBe(ID);
    expect(managedTenantId(`/tenants/${ID}`)).toBeNull();
    expect(managedTenantId('/admin/users')).toBeNull();
  });

  it('is sent with requests for its data only', () => {
    expect(tenantHeader('/admin/users')).toEqual({});
    window.history.pushState({}, '', `/tenants/${ID}/manage/users`);
    expect(tenantHeader('/admin/users?page=1')).toEqual({ 'X-Tenant': ID });
    expect(tenantHeader('/consultants/pending?page=1')).toEqual({ 'X-Tenant': ID });
    expect(tenantHeader('/consultants/c1/verify')).toEqual({ 'X-Tenant': ID });
    expect(tenantHeader('/users/me')).toEqual({});
    expect(tenantHeader(`/tenants/${ID}`)).toEqual({});
  });
});
