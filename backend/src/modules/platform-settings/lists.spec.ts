import { listSummary } from './lists';
import { AREA_GROUPS, SETTINGS, settingProblem } from './settings-catalog';
import { PRESETS, STARTER_FIELDS } from './starter-data';

const problem = (key: string, value: unknown) => settingProblem(SETTINGS.get(key)!, value);
const field = { id: 'TAX', name: 'Tax' };
const picture = `/users/avatars/${'a'.repeat(32)}.png`;

describe('settings that are lists', () => {
  it('accepts everything a site starts with, and all presets', () => {
    for (const { settings } of AREA_GROUPS) for (const setting of settings) if (setting.type === 'list') expect(settingProblem(setting, setting.default)).toBeNull();
    for (const { values } of PRESETS) for (const [key, value] of Object.entries(values)) expect(problem(key, value)).toBeNull();
  });

  it('refuses links that could run code or lead astray', () => {
    const link = (value: string) => problem('pages.menu', [{ name: 'X', link: value }]);
    for (const right of ['/pricing', '/consultants?domain=TAX', 'https://a.test/x', 'mailto:a@b.co', 'tel:+91 98']) expect(link(right)).toBeNull();
    for (const wrong of ['javascript:alert(1)', '//evil.test', '/\\evil.test', 'http://a.test', 'data:text/html,x', 'pricing', '/a b', ' ']) expect(link(wrong)).toContain('Opens');
  });

  it.each([
    ['no list', {}],
    ['no entry', ['x']],
    ['no name', [{ id: 'TAX' }]],
    ['an unknown property', [{ ...field, admin: true }]],
    ['the same code twice', [field, field]],
    ['a code with a space', [{ ...field, id: 'T X' }]],
    ['an unknown icon', [{ ...field, icon: 'skull' }]],
    ['a colour that is more', [{ ...field, color: '#fff;}' }]],
    ['on or off as text', [{ ...field, isOn: 'false' }]],
    ['lines that are no text', [{ ...field, questions: [1] }]],
    ['too many', Array.from({ length: 51 }, (_, i) => ({ id: `F${i}`, name: 'x' }))],
  ])('refuses %s', (_, value) => expect(problem('fields.list', value)).toEqual(expect.any(String)));

  it.each([
    ['an unknown currency', [{ code: 'XQQ' }]],
    ['a currency twice', [{ code: 'INR' }, { code: 'INR' }]],
    ['a country of two currencies', [{ code: 'INR', countries: ['IN'] }, { code: 'USD', countries: ['US', 'IN'] }]],
    ['an unknown country', [{ code: 'INR', countries: ['XX'] }]],
    ['an amount below nothing', [{ code: 'INR', payoutMinimum: -1 }]],
    ['an amount as a text', [{ code: 'INR', payoutMinimum: '5' }]],
    ['parts of a cent', [{ code: 'INR', payoutMinimum: 1.005 }]],
    ['only currencies that are off', [{ code: 'INR', isOn: false }]],
  ])('refuses %s', (_, value) => expect(problem('currencies.list', value)).toEqual(expect.any(String)));

  it('takes instructions for fields, each once', () => {
    const entry = { field: 'PETS', instructions: 'You know pets.' };
    expect(problem('ai.fields', [entry, { ...entry, field: 'CARS' }])).toBeNull();
    for (const value of [[entry, entry], [{ field: 'PETS' }], [{ ...entry, field: 'pets' }]]) expect(problem('ai.fields', value)).toEqual(expect.any(String));
  });

  it('takes languages, of which one is on', () => {
    expect(problem('languages.list', [{ code: 'ta' }, { code: 'hi', isOn: false }])).toBeNull();
    for (const value of [[{ code: 'xx' }], [{ code: 'hi' }, { code: 'hi' }], [{ code: 'hi', isOn: false }]]) expect(problem('languages.list', value)).toEqual(expect.any(String));
  });

  it('takes currencies', () => {
    expect(problem('currencies.list', [{ code: 'JPY', countries: ['JP'], payoutMinimum: 0.29, referralReward: 0 }, { code: 'INR', isOn: false }])).toBeNull();
  });

  it('takes only pictures that were uploaded', () => {
    expect(problem('pages.sections', [{ kind: 'text', picture }])).toBeNull();
    expect(problem('pages.sections', [{ kind: 'text', picture: 'https://a.test/x.png' }])).toContain('uploaded');
  });

  it('refuses more text than a request can carry', () => {
    const page = (slug: string) => ({ title: slug, slug, text: 'x'.repeat(19_000) });
    expect(problem('pages.own', [page('a'), page('b')])).toBeNull();
    expect(problem('pages.own', ['a', 'b', 'c', 'd', 'e'].map(page))).toContain('too long');
  });

  it('sums up a list for the history', () => {
    expect(listSummary([{ ...STARTER_FIELDS[0], isOn: false }, field])).toBe('Legal (off), Tax');
    const currencies = [{ code: 'INR', payoutMinimum: 501, countries: ['IN', 'NP'] }, { code: 'JPY', isOn: false, countries: [] }];
    expect(listSummary(currencies, SETTINGS.get('currencies.list')!.columns)).toBe('INR (smallest payout 501, default for these countries IN NP), JPY (off)');
  });
});
