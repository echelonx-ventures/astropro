import { ConfigService } from '@nestjs/config';
import { runInTenant } from '../../database/tenant-scope';
import { CryptoService } from '../../common/crypto/crypto.service';
import { PlatformSettingsService } from './platform-settings.service';
import { LEGAL_VERSION } from '../auth/legal-version';
import { AREA_GROUPS, SETTINGS, TENANT_GROUPS } from './settings-catalog';

const KEY = 'payment.stripeSecretKey';

describe('PlatformSettingsService', () => {
  let rows: Map<string, unknown>;
  let audit: any[];
  let tenantRows: any[];
  let tenants: any[];
  let legal: any[];
  let requests: any[];
  const redis = { subscribe: jest.fn(async () => undefined), publish: jest.fn(async () => undefined) };
  const prisma: any = {
    $transaction: (work: Promise<unknown>[]) => Promise.all(work),
    platformSetting: {
      findMany: jest.fn(async () => [...rows].map(([key, value]) => ({ key, value }))),
      upsert: jest.fn(async ({ create }: any) => void rows.set(create.key, create.value)),
      deleteMany: jest.fn(async ({ where }: any) => void rows.delete(where.key)),
    },
    tenantSetting: {
      findMany: jest.fn(async ({ where }: any = {}) => tenantRows.filter((row) => !where?.tenantId || row.tenantId === where.tenantId)),
      upsert: jest.fn(async ({ create }: any) => void (tenantRows = [...tenantRows.filter((row) => row.tenantId !== create.tenantId || row.key !== create.key), create])),
      deleteMany: jest.fn(async ({ where }: any) => void (tenantRows = tenantRows.filter((row) => row.tenantId !== where.tenantId || row.key !== where.key))),
    },
    tenant: { findMany: jest.fn(async () => tenants) },
    tenantConsentRequest: { findMany: jest.fn(async () => requests) },
    tenantLegalText: {
      groupBy: jest.fn(async () => legal.map(({ tenantId, key, createdAt }) => ({ tenantId, key, _max: { createdAt } }))),
      create: jest.fn(async ({ data }: any) => void legal.push({ ...data, createdAt: new Date('2030-01-02T03:04:05Z') })),
    },
    auditLog: { create: jest.fn(async ({ data }: any) => void audit.push(data)) },
  };

  prisma.platform = prisma;

  const start = async (masterKey = 'master-key') => {
    const config = new ConfigService({
      CRYPTO_MASTER_KEY: masterKey,
      payment: { stripeSecretKey: 'from-env', platformFeePercentage: 10 },
      ai: { temperature: 0.3 },
    });
    const service = new PlatformSettingsService(prisma, config, new CryptoService(config), redis as any);
    await service.onModuleInit();
    return { config, service };
  };
  const described = (service: PlatformSettingsService, key: string) =>
    service.describe().flatMap(({ settings }) => settings).find((setting) => setting.key === key)!;

  beforeEach(() => {
    rows = new Map();
    audit = [];
    tenantRows = [];
    tenants = [];
    legal = [];
    requests = [];
    jest.clearAllMocks();
  });

  it('uses a saved key at once, encrypts it, and never shows it again', async () => {
    const { config, service } = await start();
    await service.update({ [KEY]: ' the-secret ' }, 'admin');

    expect(config.get(KEY)).toBe('the-secret');
    expect(JSON.stringify([...rows])).not.toContain('the-secret');
    expect(JSON.stringify(service.describe())).not.toContain('the-secret');
    expect(JSON.stringify(audit)).not.toContain('the-secret');
    expect(audit[0]).toMatchObject({ userId: 'admin', entityId: KEY, metadata: { value: '(secret)' } });
    expect(Object.values(process.env).join()).not.toContain('the-secret');
    expect(described(service, KEY)).toMatchObject({ value: null, isSet: true, isSaved: true });
    expect(redis.publish).toHaveBeenCalled();
  });

  it('keeps it after a restart, and goes back to the environment when it is removed', async () => {
    await (await start()).service.update({ [KEY]: 'sk_live_abc' }, 'admin');
    const { config, service } = await start();
    expect(config.get(KEY)).toBe('sk_live_abc');

    await service.update({ [KEY]: null }, 'admin');
    expect(config.get(KEY)).toBe('from-env');
    expect(described(service, KEY)).toMatchObject({ isSet: true, isSaved: false });
  });

  it('says so when the master key was changed, and starts anyway', async () => {
    await (await start()).service.update({ [KEY]: 'sk_live_abc' }, 'admin');
    const { config, service } = await start('another-key');
    expect(described(service, KEY)).toMatchObject({ isUnreadable: true, isSaved: true });
    expect(config.get(KEY)).toBe('from-env');
  });

  it('keeps numbers as numbers', async () => {
    const { config, service } = await start();
    await service.update({ 'ai.temperature': 1.5, 'payment.platform_fee_percentage': 12 }, 'admin');
    expect(config.get('ai.temperature')).toBe(1.5);
    expect(config.get('payment.platformFeePercentage')).toBe(12);
  });

  it.each([
    ['payment.platform_fee_percentage', 150, 'between'],
    ['payment.platform_fee_percentage', '10', 'number'],
    ['referral.max_uses', 1.5, 'whole'],
    ['email.fromEmail', 'nobody', 'email'],
    ['payment.paypalMode', 'test', 'one of'],
    ['feature.enable_reviews', 'yes', 'on or off'],
    [KEY, 'sk_live a', 'spaces'],
    ['jwt.accessSecret', 'x', 'no setting'],
  ])('refuses %s = %s and saves nothing', async (key, value, message) => {
    const { service } = await start();
    await expect(service.update({ [KEY]: 'sk_ok', [key]: value }, 'admin')).rejects.toThrow(message);
    expect(rows.size).toBe(0);
  });

  it('keeps the last known values while the database is away', async () => {
    const { config, service } = await start();
    await service.update({ [KEY]: 'sk_live_abc' }, 'admin');
    prisma.platformSetting.findMany.mockRejectedValueOnce(new Error('away'));
    await (service as any).load();
    expect(config.get(KEY)).toBe('sk_live_abc');
  });

  describe('for tenants', () => {
    const at = <T>(tenantId: string, read: () => T) => runInTenant({ tenantId }, read);
    const may = (area: string, level = 'CHANGE') => ({ area, level, limits: {}, canDelegate: true });
    const setUp = async () => {
      tenants = [
        { id: 'top', path: '/top/', permissions: [may('platform-email')] },
        { id: 'below', path: '/top/below/', permissions: [may('platform-email'), may('platform-sms')] },
      ];
      const started = await start();
      await started.service.update({ 'ai.temperature': 0.7 }, 'admin');
      return started;
    };

    it('never gives a tenant the payment keys of the platform', async () => {
      const { config, service } = await setUp();
      expect(config.get(KEY)).toBe('from-env');
      expect(at('top', () => config.get(KEY))).toBeUndefined();
      expect(at('unknown', () => config.get(KEY))).toBeUndefined();
      await service.saveTenant(prisma, 'top', service.check({ [KEY]: 'sk_top' }));
      await service.changed();
      expect(at('top', () => config.get(KEY))).toBe('sk_top');
      expect(at('below', () => config.get(KEY))).toBeUndefined();
      expect(config.get(KEY)).toBe('from-env');
      expect(JSON.stringify([tenantRows, service.describeTenant('top')])).not.toContain('sk_top');
    });

    it('gives presets, but no keys, to a tenant without its own', async () => {
      const { config } = await setUp();
      expect(at('top', () => config.get('ai.temperature'))).toBe(0.7);
    });

    it('has no setting that is both a key and a preset', () => {
      const wrong = TENANT_GROUPS.flatMap(({ settings }) => settings).filter(({ type, isPreset }) => isPreset && (type === 'secret' || type === 'email'));
      expect(wrong).toEqual([]);
    });
  });

  describe('sharing', () => {
    const at = <T>(tenantId: string, read: () => T) => runInTenant({ tenantId }, read);
    const may = (area: string) => ({ area, level: 'CHANGE', limits: {}, canDelegate: true });
    const open = async () => {
      const config = new ConfigService({
        CRYPTO_MASTER_KEY: 'master-key',
        email: { sendgridApiKey: 'SG.platform', fromEmail: 'p@platform.test', fromName: 'Platform', supportEmail: 'help@platform.test' },
        sms: { twilioAccountSid: 'AC-platform', twilioAuthToken: 'platform' },
      });
      const service = new PlatformSettingsService(prisma, config, new CryptoService(config), redis as any);
      await service.onModuleInit();
      return { config, service };
    };

    it('needs the permission of every tenant above, and stops when one takes it back', async () => {
      tenants = [
        { id: 'top', path: '/top/', permissions: [may('platform-email')] },
        { id: 'below', path: '/top/below/', permissions: [may('platform-email'), may('platform-sms')] },
      ];
      const { config, service } = await open();
      expect(at('below', () => config.get('email.sendgridApiKey'))).toBe('SG.platform');
      expect(at('below', () => config.get('sms.twilioAuthToken'))).toBeUndefined();
      tenants[0].permissions = [];
      await service.changed();
      expect(at('below', () => config.get('email.sendgridApiKey'))).toBeUndefined();
    });

    it('never mixes an own account with that of the platform', async () => {
      tenants = [{ id: 'top', path: '/top/', permissions: [may('platform-email')] }];
      const { config, service } = await open();
      const email = () => at('top', () => config.get<Record<string, unknown>>('email'))!;
      // The messages of its customers never go to the platform.
      expect(at('top', () => ({ ...email() }))).toEqual({ sendgridApiKey: 'SG.platform', fromEmail: 'p@platform.test', fromName: undefined, supportEmail: undefined });
      await service.saveTenant(prisma, 'top', service.check({ 'email.sendgridApiKey': 'SG.own', 'email.fromName': 'Top' }));
      await service.changed();
      expect(at('top', () => ({ ...email() }))).toEqual({ sendgridApiKey: 'SG.own', fromEmail: undefined, fromName: 'Top', supportEmail: undefined });
    });
  });

  describe('brand, legal texts and rules', () => {
    const at = <T>(tenantId: string, read: () => T) => runInTenant({ tenantId }, read);
    const MAIN = '00000000-0000-4000-8000-000000000001';
    const tenant = (id: string, name: string, company = {}) => ({ id, path: `/${id}/`, name, company, countries: [] as string[], permissions: [] as any[] });
    const open = async () => {
      tenants = [tenant(MAIN, 'Platform', { legalName: 'Saved Ltd', address: '' }), tenant('a', 'Site A', { legalName: 'A Ltd' }), tenant('b', 'Site B')];
      const config = new ConfigService({ CRYPTO_MASTER_KEY: 'master-key', app: {}, legal: { legalName: 'Env Ltd', address: 'Env street' } });
      const service = new PlatformSettingsService(prisma, config, new CryptoService(config), redis as any);
      await service.onModuleInit();
      const save = async (id: string, changes: Record<string, unknown>) => {
        await service.saveTenant(prisma, id, service.check(changes, AREA_GROUPS));
        await service.changed();
      };
      return { config, service, save };
    };

    it('follows the rules of the platform until a tenant has its own', async () => {
      const { service, save } = await open();
      const limit = (id: string) => at(id, () => service.getNumber('appointment.max_unpaid_bookings', 3));
      expect(await limit('a')).toBe(3);
      await save(MAIN, { 'appointment.max_unpaid_bookings': 5 });
      expect(await limit('a')).toBe(5);
      await save('a', { 'appointment.max_unpaid_bookings': 1 });
      expect([await limit('a'), await limit('b'), await limit(MAIN)]).toEqual([1, 5, 5]);
      await save('a', { 'appointment.max_unpaid_bookings': null });
      expect(await limit('a')).toBe(5);
    });

    it('lets a tenant switch on what the platform switched off, and the other way round', async () => {
      const { service, save } = await open();
      const isOn = (id: string) => at(id, () => service.getBoolean('feature.enable_reviews', true));
      await save('a', { 'feature.enable_reviews': false });
      expect([await isOn('a'), await isOn('b')]).toEqual([false, true]);
    });

    it('never shows the brand, company or legal text of the platform at a tenant', async () => {
      const { config, service, save } = await open();
      await save(MAIN, { 'brand.color': '#112233', 'brand.headline': 'Ours', 'legal.terms': 'Our terms' });
      expect(at(MAIN, () => service.site())).toMatchObject({ name: 'Platform', color: '#112233', headline: 'Ours', company: { legalName: 'Saved Ltd', address: 'Env street' } });
      expect(at('a', () => service.site())).toMatchObject({ name: 'Site A', color: null, headline: SETTINGS.get('brand.headline')!.default, company: { legalName: 'A Ltd' } });
      expect(at('b', () => service.site()).company.legalName).toBeUndefined();
      expect(at('a', () => service.legalText('terms'))).toEqual({ text: null, version: LEGAL_VERSION });
      expect([at('a', () => config.get('app.name')), at('b', () => config.get('app.name'))]).toEqual(['Site A', 'Site B']);
      expect(at('a', () => config.get('app.brandColor'))).toBeUndefined();
    });

    it('gives every own legal text a version, and keeps the old ones', async () => {
      const { service, save } = await open();
      await save('a', { 'legal.terms': 'First' });
      expect(at('a', () => service.legalText('terms'))).toEqual({ text: 'First', version: '2030-01-02T03:04:05.000Z' });
      expect(at('a', () => service.legalText('privacy')).version).toBe(LEGAL_VERSION);
      await save('a', { 'legal.terms': null });
      expect(at('a', () => service.legalText('terms'))).toEqual({ text: null, version: LEGAL_VERSION });
      expect(legal.map(({ text }) => text)).toEqual(['First', null]);
    });

    it('has fields that follow the platform until a tenant has its own', async () => {
      const { service, save } = await open();
      const ids = (id: string) => at(id, () => service.fieldIds());
      expect(await ids('a')).toHaveLength(4);
      await save(MAIN, { 'fields.list': [{ id: 'TAX', name: 'Tax', booking: false }, { id: 'PETS', name: 'Pets', isOn: false }] });
      expect([ids('a'), ids(MAIN)]).toEqual([['TAX'], ['TAX']]);
      await save('a', { 'fields.list': [{ id: 'YOGA', name: 'Yoga', aiChat: false }] });
      expect([ids('a'), ids('b')]).toEqual([['YOGA'], ['TAX']]);

      expect(at('a', () => service.requireField('YOGA', 'booking')).name).toBe('Yoga');
      for (const [id, field, use] of [['a', 'YOGA', 'aiChat'], ['a', 'TAX', undefined], ['b', 'TAX', 'booking'], ['b', 'PETS', undefined]] as const) {
        expect(() => at(id, () => service.requireField(field, use))).toThrow('not offered');
      }
      expect(at('b', () => service.fieldName('PETS'))).toBe('Pets');
    });

    it('still knows the names of fields that were shown once', async () => {
      const { service, save } = await open();
      const names = (id: string) => at(id, () => service.site().fieldNames);
      expect(names('a')).toEqual({});
      const [tax, pets] = [{ id: 'TAX', name: 'Tax help' }, { id: 'PETS', name: 'Pets' }];
      await save(MAIN, { 'fields.list': [tax, { id: 'SOON', name: 'Secret plan', isOn: false }] });
      await save(MAIN, { 'fields.list': [pets] });
      expect(names('b')).toMatchObject({ TAX: 'Tax help', LEGAL: 'Legal' });
      expect(names('b')).not.toHaveProperty('SOON');
      expect(names('b')).not.toHaveProperty('PETS');
      expect(at('b', () => service.fieldName('TAX'))).toBe('Tax help');

      // With a list of its own, it keeps what it had until then, and what the platform does later is not its business.
      await save('a', { 'fields.list': [{ id: 'YOGA', name: 'Yoga' }] });
      await save(MAIN, { 'fields.list': [{ id: 'NEW', name: 'New' }] });
      await save(MAIN, { 'fields.list': [tax] });
      expect(names('a')).toMatchObject({ TAX: 'Tax help', PETS: 'Pets' });
      expect(names('a')).not.toHaveProperty('NEW');
      await save('a', { 'fields.list': [{ id: 'YOGA', name: 'Yoga class', isOn: false }, pets] });
      expect(names('a').YOGA).toBe('Yoga class');
      await save('a', { 'fields.list': null });
      expect(names('a')).toMatchObject({ YOGA: 'Yoga class', PETS: 'Pets' });
      expect(names('a')).not.toHaveProperty('TAX');
      expect(names('b')).not.toHaveProperty('YOGA');
    });

    it('has currencies that follow the platform until a tenant has its own', async () => {
      const { service, save } = await open();
      const codes = (id: string) => at(id, () => service.currencyCodes());
      expect(codes('a')).toEqual(['USD', 'EUR', 'GBP', 'INR']);
      await save(MAIN, { 'currencies.list': [{ code: 'JPY', payoutMinimum: 5000 }, { code: 'INR', countries: ['IN', 'NP'] }, { code: 'EUR', isOn: false, payoutMinimum: 20 }] });
      await save('a', { 'currencies.list': [{ code: 'INR' }] });
      expect([codes('a'), codes('b')]).toEqual([['INR'], ['JPY', 'INR']]);

      const first = (id: string, country?: string) => at(id, () => service.defaultCurrency(country));
      expect([first('b'), first('b', 'NP'), first('b', 'FR'), first('a', 'JP')]).toEqual(['JPY', 'INR', 'JPY', 'INR']);
      expect(() => at('a', () => service.requireCurrency('JPY'))).toThrow('not offered');
      expect(() => at('b', () => service.requireCurrency('EUR'))).toThrow('not offered');
      // Earnings in it are still paid out.
      expect(at('b', () => service.currency('EUR')).payoutMinimum).toBe(20);
      expect(() => service.check({ 'currencies.list': [{ code: 'INR', isOn: false }] }, AREA_GROUPS)).toThrow('at least one');
    });

    it('keeps to the currencies and countries that a tenant is limited to, also when the limit is newer', async () => {
      const { service, save } = await open();
      await save('a', { 'currencies.list': [{ code: 'INR' }, { code: 'USD' }] });
      const limit = async (currencies: string[], countries: string[], own: string[] = []) => {
        const may = (area: string, allowed: string[]) => ({ area, level: 'VIEW', limits: { allowed }, canDelegate: false });
        Object.assign(tenants[1], { countries: own, permissions: [may('currencies', currencies), may('countries', countries)] });
        await service.changed();
        return at('a', () => [service.currencyCodes(), service.countries()]);
      };
      expect(await limit(['USD', 'JPY'], ['IN', 'NP'], ['IN', 'US'])).toEqual([['USD'], ['IN']]);
      expect(await limit(['JPY'], ['NP'], ['IN'])).toEqual([['JPY'], ['NP']]);
      const from = (country: string | null) => () => at('a', () => service.requireCountry(country));
      expect(from('NP')).not.toThrow();
      expect(from('IN')).toThrow('not offered in India');
      expect(from(null)).toThrow('choose your country');
      await limit([], []);
      expect(from('NP')).toThrow('not offered');
      expect(at('a', () => service.defaultCurrency())).toBe('INR');
      expect(() => at('b', () => service.requireCountry(null))).not.toThrow();
    });

    it('leaves out of the menus what is not there', async () => {
      const { service, save } = await open();
      const menu = (id: string) => at(id, () => service.site().menu.map(({ name }) => name));
      expect(menu('a')).toContain('Astrology');
      const own = { title: 'Story', slug: 'story', text: 'Hi' };
      await save('a', { 'fields.list': [{ id: 'TAX', name: 'Tax' }], 'pages.menu': [{ name: 'Stars', link: '/astrology' }, { name: 'Story', link: '/pages/story' }, { name: 'Prices', link: '/pricing' }] });
      expect(menu('a')).toEqual(['Prices']);
      await save('a', { 'pages.own': [own] });
      expect(menu('a')).toEqual(['Story', 'Prices']);
      expect(at('a', () => service.page('story'))).toEqual({ title: 'Story', text: 'Hi' });
      expect(at('b', () => service.page('story'))).toBeNull();
      await save('a', { 'pages.own': [{ ...own, isOn: false }] });
      expect(at('a', () => service.page('story'))).toBeNull();
    });

    it('never shows the pages or design of the platform at a tenant', async () => {
      const { service, save } = await open();
      await save(MAIN, { 'pages.sections': [{ kind: 'text', title: 'Ours' }], 'design.font': 'Lora' });
      expect(at(MAIN, () => service.site())).toMatchObject({ sections: [{ title: 'Ours' }], design: { font: 'Lora' } });
      expect(at('a', () => service.site()).design.font).toBe('Inter');
      expect(JSON.stringify(at('a', () => service.site()).sections)).not.toContain('Ours');
    });

    it('refuses what is no colour, and pictures that were not uploaded', async () => {
      const { service } = await open();
      for (const wrong of [{ 'brand.color': 'red' }, { 'brand.logo': 'https://elsewhere.test/a.png' }, { 'brand.logo': '/users/avatars/../x.png' }, { 'legal.terms': 'x'.repeat(30_001) }, { [KEY]: 'sk_x' }]) {
        expect(() => service.check(wrong, AREA_GROUPS)).toThrow();
      }
      // The page of the settings does not write legal texts past their versions.
      expect(() => service.check({ 'legal.terms': 'x' })).toThrow();
    });
  });

  it('every service setting has its place in the configuration', () => {
    const sections = Object.values(jest.requireActual<Record<string, any>>('../../config'));
    const config = Object.assign({}, ...sections.map((section) => ({ [String(section.KEY).match(/\((.*)\)/)![1]]: section() })));
    for (const { config: path } of SETTINGS.values()) {
      if (!path) continue;
      const [section, name] = path.split('.');
      expect(Object.keys(config[section] ?? {})).toContain(name);
    }
  });

  describe('ways to sign in', () => {
    const MAIN = '00000000-0000-4000-8000-000000000001';
    const inTenant = <T>(tenantId: string, work: () => T) => runInTenant({ tenantId }, work);
    const change = (values: Record<string, unknown>) => Object.entries(values).map(([key, value]) => ({ setting: SETTINGS.get(key)!, value }));
    const startWith = async (values: Record<string, unknown>) => {
      tenants = [{ id: 'tenant', path: '/tenant/', permissions: [] }];
      tenantRows = Object.entries(values).map(([key, value]) => ({ tenantId: 'tenant', key, value }));
      return (await start()).service;
    };

    it('starts as before: with a password, and open to new people', async () => {
      const service = await startWith({});
      expect(inTenant('tenant', () => service.signIn())).toEqual({ password: true, google: false, emailCode: false, phone: false, phonePrefixes: [], registration: true, byInvitation: false });
    });

    it('never shows a way that cannot work, and locks nobody out when a service is gone', async () => {
      const service = await startWith({ 'signin.password': false, 'signin.email_code': true, 'signin.phone': true, 'signin.phone_prefixes': '+91, +971' });
      expect(inTenant('tenant', () => service.signIn())).toMatchObject({ password: true, emailCode: false, phone: false, phonePrefixes: ['+91', '+971'] });
    });

    it('keeps the password at the main platform, whatever is saved', async () => {
      rows.set('signin.password', false).set('signin.google', true);
      const { service, config } = await start();
      jest.spyOn(config, 'get').mockReturnValue('set');
      expect(inTenant(MAIN, () => service.signIn())).toMatchObject({ password: true, google: true });
    });

    it('refuses to switch off the last way, and the password at the main platform', async () => {
      const service = await startWith({ 'signin.google': false });
      expect(() => service.checkSignIn('tenant', change({ 'signin.password': false }))).toThrow('At least one');
      expect(() => service.checkSignIn('tenant', change({ 'signin.password': false, 'signin.email_code': true }))).not.toThrow();
      expect(() => service.checkSignIn('tenant', change({ 'signin.password': false, 'signin.google': null }))).not.toThrow();
      expect(() => service.checkSignIn(MAIN, change({ 'signin.password': false, 'signin.email_code': true }))).toThrow('stays on');
      expect(() => service.check({ 'signin.phone_prefixes': '91' }, AREA_GROUPS)).toThrow('country codes');
    });

    it('remembers for what version a tenant asks for consent, until it stops', async () => {
      const createdAt = new Date();
      requests = [{ tenantId: 'tenant', page: 'terms', version: 'v2', createdAt }, { tenantId: 'tenant', page: 'privacy', version: null, createdAt }];
      const service = await startWith({});
      expect(inTenant('tenant', () => [service.consentRequest('terms'), service.consentRequest('privacy')])).toEqual([{ version: 'v2', createdAt }, null]);
      expect(inTenant('other', () => service.consentRequest('terms'))).toBeNull();
    });
  });
});
