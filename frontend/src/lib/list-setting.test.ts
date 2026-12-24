import { cleanList, titledLines, toCode } from './list-setting';

it('makes a code that is not taken, in any script', () => {
  expect(toCode('Real Estate', [])).toBe('REAL_ESTATE');
  expect(toCode('Real estate', ['REAL_ESTATE'])).toBe('REAL_ESTATE_2');
  expect(toCode('3D printing', [])).toBe('D_PRINTING');
  expect(toCode('ज्योतिष', ['FIELD'])).toBe('FIELD_2');
});

it('leaves out what is empty, but keeps what is off', () => {
  expect(cleanList([{ name: ' A ', text: '', isOn: false, lines: ['x ', '', ' '], none: [''] }])).toEqual([{ name: 'A', isOn: false, lines: ['x'] }]);
});

it('reads titles and texts', () => {
  expect(titledLines('One | first\n\nTwo\nA | b | c')).toEqual([{ title: 'One', text: 'first' }, { title: 'Two', text: '' }, { title: 'A', text: 'b | c' }]);
});
