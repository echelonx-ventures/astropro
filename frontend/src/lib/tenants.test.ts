import { asTree, COUNTRIES, isAtLeast, toSlug } from './tenants';
import type { TenantListItem } from './api/tenants';

const tenant = (id: string, parentId: string | null) => ({ id, parentId, name: id }) as TenantListItem;

describe('tenants', () => {
  it('puts every tenant below the one above it', () => {
    const items = [tenant('b1', 'b'), tenant('b', null), tenant('a', null), tenant('a1x', 'a1'), tenant('a1', 'a')];
    expect(asTree(items).map(({ id, depth }) => `${depth}${id}`)).toEqual(['0a', '1a1', '2a1x', '0b', '1b1']);
  });

  it('makes an address from a name', () => {
    expect(toSlug('  Café & Söhne! ')).toBe('cafe-sohne');
    expect(toSlug('हिन्दी')).toBe('');
  });

  it('lists each country once', () => {
    const codes = COUNTRIES.map(({ code }) => code);
    expect(codes).toEqual(expect.arrayContaining(['IN', 'US', 'GB', 'DE']));
    expect(codes).not.toContain('EU');
    expect(new Set(COUNTRIES.map(({ name }) => name)).size).toBe(COUNTRIES.length);
  });

  it('orders the levels', () => {
    expect(isAtLeast('CHANGE', 'PROPOSE')).toBe(true);
    expect(isAtLeast('VIEW', 'PROPOSE')).toBe(false);
  });
});
