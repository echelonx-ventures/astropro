import { textsForLog, textsProblem } from './texts';

describe('own texts', () => {
  it.each([
    ['no texts', null],
    ['a list', []],
    ['an unknown language', { xx: { Hello: 'x' } }],
    ['a language that is no list of texts', { hi: 'x' }],
    ['an empty original', { hi: { ' ': 'x' } }],
    ['a number', { hi: { Hello: 5 } }],
    ['an empty text', { hi: { Hello: '  ' } }],
    ['a text that is much too long', { hi: { Hello: 'x'.repeat(60_001) } }],
    ['a lost value', { hi: { 'Page {page} of {total}': 'पेज {page}' } }],
    ['a value that is never filled in', { hi: { Hello: 'x {name}' } }],
    ['a lost link', { hi: { 'Read the <1>terms</1>': 'शर्तें' } }],
    ['more texts than there can be', { hi: Object.fromEntries(Array.from({ length: 5_001 }, (_, i) => [`t${i}`, 'x'])) }],
  ])('refuses %s', (_, texts) => expect(textsProblem(texts)).toEqual(expect.any(String)));

  it('takes texts, removals and the fingerprints of long ones', () => {
    expect(textsProblem({ hi: { 'Page {page} of {total}': '{total} / {page}', Hello: null, '#abc123-900': 'about {anything}' }, en: { Consultant: 'Astrologer' } })).toBeNull();
  });

  it('sums them up for the history', () => {
    expect(textsForLog({ hi: { Hello: 'नमस्ते', Bye: null } })).toEqual({ 'Texts in Hindi': '"Hello": "नमस्ते", "Bye": removed' });
    const many = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`t${i}`, 'x']));
    expect(textsForLog({ ta: many, hi: { '#abc-900': 'x' } })).toEqual({ 'Texts in Tamil': '6 changed', 'Texts in Hindi': '1 changed' });
  });
});
