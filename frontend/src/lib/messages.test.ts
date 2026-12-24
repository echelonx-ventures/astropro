import { changedTexts, wordingOf } from './messages';

const part = (name: string, shipped: string | null = null) => ({ part: name, key: `message:a.${name}`, source: `source ${name}`, shipped });

it('saves only what differs, and null for what was emptied', () => {
  const own = { a: 'A', b: 'B' };
  expect(changedTexts({ a: 'A ', b: ' ', c: 'C', d: '' }, own)).toEqual({ b: null, c: 'C' });
});

it('shows the inherited text in the preview once a box is empty', () => {
  const parts = [part('subject', 'shipped'), part('text'), part('button', 'shipped'), part('sms')];
  const draft = { 'message:a.subject': '', 'message:a.text': ' ', 'message:a.button': 'Go', 'message:a.sms': '', 'message:other.text': 'x' };
  expect(wordingOf(parts, draft, { platform: { 'message:a.subject': 'platform' } })).toEqual({
    'message:a.subject': 'platform',
    'message:a.text': 'source text',
    'message:a.button': 'Go',
  });
});
