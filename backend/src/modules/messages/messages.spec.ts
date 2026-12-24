import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { ConfigService } from '@nestjs/config';
import { channelSetting, CHANNELS, isMessage, LAYOUT, LAYOUT_ID, MESSAGE_IDS, messageKey, messageOf, messageProblem, Part, sourceParts } from './catalog';
import { HINDI } from './hindi';
import { MessageWriter } from './message-writer.service';
import { emailHtml, fill, formatValue, textOn } from './render';

const partsIn = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();

describe('the catalogue', () => {
  it.each([...MESSAGE_IDS, LAYOUT_ID])('%s is right, and complete in Hindi', (id) => {
    const parts = Object.entries(sourceParts(id)!) as [Part, string][];
    for (const [part, text] of parts) expect(messageProblem(messageKey(id, part), text)).toBeNull();
    const hindi = HINDI[id as keyof typeof HINDI];
    expect(Object.keys(hindi).sort()).toEqual(parts.map(([part]) => part).filter((part) => part !== 'sms').sort());
    for (const [part, text] of Object.entries(hindi)) expect(partsIn(text)).toEqual(partsIn(sourceParts(id)![part as Part]!));
  });

  it('shows an example for every value, and no other', () => {
    for (const id of MESSAGE_IDS) {
      const { subject, text, values = {} } = messageOf(id);
      const used = partsIn(subject + text).map((name) => name.slice(1, -1));
      expect(used.filter((name) => name !== 'site' && !(name in values))).toEqual([]);
    }
  });

  it('is sent from somewhere', () => {
    const root = join(__dirname, '../..');
    const code = (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts') && !file.includes('messages/'))
      .map((file) => readFileSync(join(root, file), 'utf8'))
      .join('\n');
    const isSent = (id: string) => code.includes(`'${id}'`) || code.includes(`\`${id.replace(/(24|1)h/, '${type}')}\``);
    expect(MESSAGE_IDS.filter((id) => !isSent(id))).toEqual([]);
  });

  it.each([
    ['an unknown message', 'message:nothing.text', 'x'],
    ['an unknown part', 'message:welcome.nothing', 'x'],
    ['a name every object has', 'message:constructor.text', 'x'],
    ['an unknown value', 'message:welcome.text', 'Hi {password}'],
    ['a value of another message', 'message:welcome.text', 'Hi {amount}'],
    ['a subject that is too long', 'message:welcome.subject', 'x'.repeat(201)],
  ])('refuses %s', (_, key, text) => expect(messageProblem(key, text)).toEqual(expect.any(String)));

  it('may leave values out and use the common ones', () => {
    expect(messageProblem('message:payment_received.text', '{firstName}, thank you! {site}')).toBeNull();
    expect(isMessage('toString')).toBe(false);
    expect(Object.keys(LAYOUT)).toHaveLength(3);
  });
});

describe('writing', () => {
  const reader = { firstName: 'Asha', language: 'en', timeZone: 'Asia/Kolkata' };

  it('writes money and time as the reader knows them', () => {
    expect(formatValue({ amount: '900', currency: 'INR' }, reader)).toBe('₹900.00');
    expect(formatValue({ amount: '5000', currency: 'JPY' }, reader)).toBe('¥5,000');
    const time = { time: '2027-01-15T12:00:00Z' };
    expect(formatValue(time, reader)).toMatch(/January 15, 2027.*5:30\sPM \(Asia\/Kolkata\)/);
    expect(formatValue(time, { ...reader, language: 'hi' })).toContain('जनवरी');
    expect(formatValue(time, { ...reader, timeZone: 'Nowhere' })).toContain('(UTC)');
  });

  it('fills in once: what somebody typed is not filled in again', () => {
    expect(fill('{a} {b} {c}', { a: '{b}', b: 'x' })).toBe('{b} x ');
  });

  it('writes text that can be read on the colour', () => {
    expect([textOn('#ffcc00'), textOn('#ffffff'), textOn('#112233'), textOn('#4f46e5')]).toEqual(['#111827', '#111827', '#ffffff', '#ffffff']);
  });

  it('lets nobody put HTML into an email', () => {
    const bad = '<img src=x onerror="alert(1)">';
    const html = emailHtml({ language: 'ur', site: bad, color: '#112233', subject: bad, greeting: bad, text: bad, button: { label: bad, url: `https://a.test/"${bad}` }, copy: bad, footer: bad });
    expect(html).not.toContain('<img');
    expect(html).not.toContain('"alert');
    expect(html).toContain('dir="rtl"');
  });

  describe('for a site', () => {
    let saved: Record<string, Record<string, string>>;
    let switches: Record<string, boolean>;
    const settings: any = {
      messageTexts: async (language: string) => saved[language] ?? {},
      getBoolean: async (key: string, preset: boolean) => switches[key] ?? preset,
    };
    const writer = new MessageWriter(settings, new ConfigService({ app: { name: 'Star Path', brandColor: '#ffcc00', frontendUrl: 'https://a.test' } }));
    const values = { amount: { amount: '900', currency: 'INR' }, reference: 'APT-1', appointmentId: 'a1' };
    const write = (language: string, drafts?: Record<string, string>) => writer.write('payment_received', values, { ...reader, language }, drafts);
    beforeEach(() => {
      saved = {};
      switches = {};
    });

    it('has its name, colour, address and language', async () => {
      const { subject, html } = await write('hi');
      expect(subject).toBe('भुगतान मिल गया');
      for (const text of ['lang="hi"', 'Star Path', 'नमस्ते Asha,', '₹900.00', 'background: #ffcc00', 'href="https://a.test/appointments/a1"']) expect(html).toContain(text);
      expect(html).not.toMatch(/\{\w+\}/);
    });

    it('takes its own words first, then those that come with the code, then English', async () => {
      const key = messageKey('payment_received', 'text');
      saved = { en: { [key]: 'Thanks for {amount}' } };
      expect((await write('en')).text).toBe('Thanks for ₹900.00');
      expect((await write('hi')).text).toContain('भुगतान मिल गया');
      expect((await write('ta')).text).toMatch(/^Thanks for/);
      saved.hi = { [key]: 'धन्यवाद' };
      expect((await write('hi')).text).toBe('धन्यवाद');
      expect((await write('hi', { [key]: 'नया' })).text).toBe('नया');
    });

    it('sends the text as SMS unless there is a shorter one', async () => {
      expect((await write('en')).sms).toBe('Star Path: We received your payment of ₹900.00. Your appointment APT-1 is confirmed.');
      saved = { en: { [messageKey('payment_received', 'sms')]: 'Paid: {amount}' } };
      expect((await write('en')).sms).toBe('Paid: ₹900.00');
    });

    it('has a plain text for programs without HTML, with the address but no HTML', async () => {
      const text = MessageWriter.plain(await writer.write('new_message', { message: 'a <b> & "c"' }, reader));
      expect(text).toContain('a <b> & "c"');
      expect(text).toContain('https://a.test/messages');
      expect(text).not.toMatch(/style=|<p|&#/);
    });

    it('goes where the site wants, but always sends what people need to sign in', async () => {
      expect(await writer.channelsOf('payment_received')).toEqual(['in_app', 'email']);
      switches = Object.fromEntries(MESSAGE_IDS.flatMap((id) => CHANNELS.map((channel) => [channelSetting(id, channel), channel === 'sms'])));
      expect(await writer.channelsOf('payment_received')).toEqual(['sms']);
      expect(await writer.channelsOf('new_message')).toEqual([]);
      expect(await writer.channelsOf('password_reset')).toEqual(['email']);
      expect(await writer.channelsOf('verify_email')).toEqual(['email']);
    });
  });
});
