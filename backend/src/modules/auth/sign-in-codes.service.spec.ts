import { runInTenant } from '../../database/tenant-scope';
import { readPhone, SignInCodes } from './sign-in-codes.service';

describe('readPhone', () => {
  it('reads numbers as people write them', () => {
    expect(readPhone('+91 98765-43210', [])).toBe('+919876543210');
    expect(readPhone('0091 (98765) 43210', [])).toBe('+919876543210');
    expect(readPhone('098765 43210', ['+91'])).toBe('+919876543210');
    // Which country it is has to be clear.
    expect(readPhone('9876543210', ['+91', '+971'])).toBeNull();
    expect(readPhone('9876543210', [])).toBeNull();
    for (const wrong of ['', '+', '+12', '+0987654321', 'abc', '+91987654321012345']) expect(readPhone(wrong, ['+91'])).toBeNull();
  });
});

describe('SignInCodes', () => {
  let store: Map<string, string>;
  let smsPerDay: number;
  const redis = {
    get: async (key: string) => store.get(key) ?? null,
    take: async (key: string) => {
      const value = store.get(key) ?? null;
      store.delete(key);
      return value;
    },
    del: async (key: string) => void store.delete(key),
    setex: async (key: string, _: number, value: string) => void store.set(key, value),
    increment: async (key: string) => {
      const next = Number(store.get(key) ?? 0) + 1;
      store.set(key, String(next));
      return next;
    },
  };
  const codes = new SignInCodes(redis as any, { getNumber: async () => smsPerDay } as any);
  const inTenant = <T>(work: () => Promise<T>, tenantId = 'a') => runInTenant({ tenantId }, work);
  const wrongOf = (code: string) => (code === '000000' ? '111111' : '000000');

  beforeEach(() => {
    store = new Map();
    smsPerDay = 200;
  });

  it('works once, for one address, one purpose and one tenant', async () => {
    const code = await inTenant(() => codes.create('sign_in', 'a@b.co'));
    expect(code).toMatch(/^\d{6}$/);
    expect(JSON.stringify([...store])).not.toContain(code);
    expect(JSON.stringify([...store])).not.toContain('a@b.co');
    await expect(inTenant(() => codes.use('sign_in', 'other@b.co', code))).rejects.toThrow('wrong');
    await expect(inTenant(() => codes.use('add_phone:u', 'a@b.co', code))).rejects.toThrow('wrong');
    await expect(inTenant(() => codes.use('sign_in', 'a@b.co', code), 'b')).rejects.toThrow('wrong');
    await inTenant(() => codes.use('sign_in', 'a@b.co', code));
    await expect(inTenant(() => codes.use('sign_in', 'a@b.co', code))).rejects.toThrow('wrong');
  });

  it('is worthless after five wrong tries', async () => {
    const code = await inTenant(() => codes.create('sign_in', 'a@b.co'));
    for (let i = 0; i < 5; i++) await expect(inTenant(() => codes.use('sign_in', 'a@b.co', wrongOf(code)))).rejects.toThrow('wrong or has expired');
    await expect(inTenant(() => codes.use('sign_in', 'a@b.co', code))).rejects.toThrow('Too many');
  });

  it('sends only so many to one address, and by SMS in a day', async () => {
    for (let i = 0; i < 10; i++) await inTenant(() => codes.create('sign_in', 'a@b.co'));
    await expect(inTenant(() => codes.create('sign_in', 'a@b.co'))).rejects.toThrow('Too many codes');
    smsPerDay = 2;
    await inTenant(() => codes.create('sign_in', '+919876543210'));
    await inTenant(() => codes.create('sign_in', '+919876543211'));
    await expect(inTenant(() => codes.create('sign_in', '+919876543212'))).rejects.toThrow('No more codes');
    await inTenant(() => codes.create('sign_in', '+919876543212'), 'b');
    await inTenant(() => codes.create('sign_in', 'c@b.co'));
  });
});
