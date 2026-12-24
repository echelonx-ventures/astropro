import { render } from '@testing-library/react';
import { chooseLanguage, directionOf, splitPath } from './choose';
import { inParts, ownTexts } from './own-texts';
import { createT, textKey } from './translate';
import { translateSite } from './translate-site';

const t = createT('hi', {
  'Page {page} of {total}': 'पेज {page} / {total}',
  '<1>Sign in</1> or <2>create an account</2>': '<2>खाता बनाएँ</2> या <1>साइन इन करें</1>',
  Cancelled: 'रद्द',
  'This appointment can no longer be changed ({status})': 'अब नहीं बदला जा सकता ({status})',
  'Appointment {reference} was cancelled. Reason: {reason}': 'रद्द: {reference}, {reason}',
  Legal: 'कानूनी',
});

describe('t', () => {
  it('fills in values, and shows the original where there is no translation', () => {
    expect(t('Page {page} of {total}', { page: 2, total: 9 })).toBe('पेज 2 / 9');
    expect(t('Hello {name}', { name: 'Asha' })).toBe('Hello Asha');
    // Not a text of ours, and not something of every object either.
    expect(t('constructor')).toBe('constructor');
    expect(t('')).toBe('');
  });

  it('does not take what a person typed for a place to fill in', () => {
    expect(t('Hello {name}', { name: '{page} $&' })).toBe('Hello {page} $&');
  });

  it('puts links where the translation has them', () => {
    const { container } = render(<p>{t.rich('<1>Sign in</1> or <2>create an account</2>', [<a key="a" href="/login" />, <a key="b" href="/register" />])}</p>);
    expect(container.textContent).toBe('खाता बनाएँ या साइन इन करें');
    expect([...container.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual(['/register', '/login']);
  });

  it('translates finished messages of the API', () => {
    expect(t.message('This appointment can no longer be changed (cancelled)')).toBe('अब नहीं बदला जा सकता (रद्द)');
    expect(t.message('Appointment AB-1 was cancelled. Reason: I am (very) ill')).toBe('रद्द: AB-1, I am (very) ill');
    expect(t.message('Something else')).toBe('Something else');
  });

  it('finds long texts by a fingerprint that differs with every text', () => {
    const long = 'a'.repeat(400);
    expect(textKey(long)).toMatch(/^#[0-9a-z]+-400$/);
    expect(textKey(`${long.slice(1)}b`)).not.toBe(textKey(long));
    expect(createT('hi', { [textKey(long)]: 'x' })(long)).toBe('x');
  });
});

describe('choosing a language', () => {
  it('takes it from the address', () => {
    expect(splitPath('/hi/about')).toEqual({ language: 'hi', path: '/about' });
    expect(splitPath('/hi')).toEqual({ language: 'hi', path: '/' });
    expect(splitPath('/pt-BR/login')).toEqual({ language: 'pt-BR', path: '/login' });
    for (const path of ['/', '/about', '/user', '/ai-chat', '/hindi', '/api/x']) expect(splitPath(path)).toEqual({ language: null, path });
  });

  it('goes by the choice, then the browser, then the site', () => {
    expect(chooseLanguage(['en', 'hi'], ['hi', 'en'])).toBe('hi');
    expect(chooseLanguage(['en', 'hi'], ['fr', undefined], 'fr,hi-IN;q=0.8,en;q=0.5')).toBe('hi');
    expect(chooseLanguage(['en', 'hi'], [null], 'hi;q=0.2,en-GB')).toBe('en');
    expect(chooseLanguage(['hi', 'en'], [], 'fr')).toBe('hi');
    expect(chooseLanguage(['en', 'hi'], [], 'hi;q=0')).toBe('en');
    expect(chooseLanguage(['ta'], ['hi'], 'en')).toBe('ta');
  });

  it('knows which are written from the right', () => {
    expect([directionOf('ur'), directionOf('hi')]).toEqual(['rtl', 'ltr']);
  });
});

it('translates what a site wrote, but not what is saved with bookings and profiles', () => {
  const site = {
    headline: 'Legal',
    intro: 'x',
    fields: [{ id: 'LEGAL', name: 'Legal', specialties: ['Legal'], questions: ['Legal'] }],
    sections: [{ kind: 'text', title: 'Legal' }],
    menu: [{ name: 'Legal', link: '/' }],
    footer: [],
  };
  const { headline, fields, sections, menu } = translateSite(site as never, t);
  expect([headline, fields[0].name, sections[0].title, menu[0].name]).toEqual(Array(4).fill('कानूनी'));
  expect(fields[0]).toMatchObject({ id: 'LEGAL', specialties: ['Legal'], questions: ['Legal'] });
  // Fields of old bookings; an API from before an update does not send them.
  expect(translateSite({ ...site, fieldNames: { OLD: 'Legal' } } as never, t).fieldNames).toEqual({ OLD: 'कानूनी' });
});

it('lists the own texts of a site, without codes, links and switches', () => {
  const columns = [
    { key: 'code', type: 'code' },
    { key: 'name', type: 'text' },
    { key: 'link', type: 'link' },
    { key: 'questions', type: 'lines' },
  ];
  const groups = [
    { area: 'fields', settings: [{ type: 'list', columns, value: [{ code: 'A', name: 'Tarot', link: '/x', questions: ['When?', 'Where?'] }] }] },
    {
      area: 'brand',
      settings: [
        { type: 'text', value: 'Welcome' },
        { type: 'color', value: '#ffffff' },
      ],
    },
    { area: 'rules', settings: [{ type: 'text', value: 'Not shown' }] },
  ];
  expect(ownTexts(groups as never)).toEqual(['Tarot', 'When?', 'Where?', 'Welcome']);
});

it('splits a whole language into requests that the API takes', () => {
  const changes = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`text ${i}`, 'हिन्दी '.repeat(10)]));
  const parts = inParts(changes);
  expect(parts.length).toBeGreaterThan(2);
  expect(Object.assign({}, ...parts)).toEqual(changes);
  for (const part of parts) expect(Buffer.byteLength(JSON.stringify(part))).toBeLessThan(90_000);
  expect(inParts({})).toEqual([]);
});
