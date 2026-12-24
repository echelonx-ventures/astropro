import { AREAS, EVERYTHING, findArea, least, NOTHING, Permission, readLimits, reasonAgainst } from './permissions';
import { isCountry } from '../../common/countries';

const permission = (values: Partial<Permission>): Permission => ({ ...EVERYTHING, ...values });
const countries = findArea('countries')!;
const tenants = findArea('tenants')!;

describe('tenant permissions', () => {
  it('starts closed', () => {
    expect(least(EVERYTHING, NOTHING)).toEqual(NOTHING);
  });

  it('takes the lower level, the shorter list and the smaller number', () => {
    const above = permission({ level: 'PROPOSE', limits: { allowed: ['IN', 'NP'], n: 5 } });
    const below = permission({ limits: { allowed: ['NP', 'US'], n: 9 }, canDelegate: false });
    const expected = { level: 'PROPOSE', limits: { allowed: ['NP'], n: 5 }, canDelegate: false };
    expect(least(above, below)).toEqual(expected);
    expect(least(below, above)).toEqual(expected);
  });

  it('keeps a limit from above when there is none below', () => {
    expect(least(permission({ limits: { allowed: ['IN'] } }), EVERYTHING).limits).toEqual({ allowed: ['IN'] });
  });

  it('allows nothing when two lists have nothing in common', () => {
    const result = least(permission({ limits: { allowed: ['IN'] } }), permission({ limits: { allowed: ['US'] } }));
    expect(result.limits).toEqual({ allowed: [] });
  });

  it('refuses to pass on more than somebody has', () => {
    const own = permission({ level: 'PROPOSE', limits: { allowed: ['IN'] } });
    expect(reasonAgainst(countries, permission({ level: 'CHANGE' }), own)).toMatch('more than you have');
    expect(reasonAgainst(countries, permission({ level: 'VIEW', limits: { allowed: ['US'] } }), own)).toMatch('beyond your own limit: IN');
    expect(reasonAgainst(countries, permission({ level: 'VIEW', limits: { allowed: ['IN'] } }), own)).toBeNull();
    expect(reasonAgainst(countries, NOTHING, { ...own, canDelegate: false })).toMatch('may not pass on');
    expect(reasonAgainst(tenants, permission({ limits: { maxTenants: 6 } }), permission({ limits: { maxTenants: 5 } }))).toMatch('limit: 5');
  });

  it.each([
    [{ allowed: 'IN' }],
    [{ allowed: ['India'] }],
    [{ allowed: ['XQ'] }],
    [{ other: 1 }],
  ])('refuses the limits %j', (input) => {
    expect(readLimits(countries, input)).toHaveProperty('error');
  });

  it.each([[-1], [1.5], ['3'], [Infinity]])('refuses %p as a number', (value) => {
    expect(readLimits(tenants, { maxTenants: value })).toHaveProperty('error');
  });

  it('reads limits, and leaves out empty ones', () => {
    expect(readLimits(countries, { allowed: ['US', 'IN', 'US'] })).toEqual({ limits: { allowed: ['IN', 'US'] } });
    expect(readLimits(tenants, { maxTenants: 0, maxLevels: null })).toEqual({ limits: { maxTenants: 0 } });
  });

  it('limits languages to those that exist', () => {
    const languages = findArea('languages')!;
    expect(readLimits(languages, { allowed: ['hi', 'en'] })).toEqual({ limits: { allowed: ['en', 'hi'] } });
    expect(readLimits(languages, { allowed: ['IN'] })).toHaveProperty('error');
  });

  it('knows countries', () => {
    expect(['IN', 'US', 'GB'].every(isCountry)).toBe(true);
    expect(['in', 'ZZZ', ''].some(isCountry)).toBe(false);
  });

  it('has every area once, and all can be hidden', () => {
    expect(new Set(AREAS.map((area) => area.id)).size).toBe(AREAS.length);
    expect(AREAS.every((area) => (area.levels as readonly string[]).includes('HIDDEN'))).toBe(true);
  });
});
