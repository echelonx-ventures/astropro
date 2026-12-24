import { ConfigService } from '@nestjs/config';
import { runInTenant } from '../../database/tenant-scope';
import { CryptoService } from '../../common/crypto/crypto.service';
import { PlatformSettingsService } from './platform-settings.service';
import { SETTINGS, TENANT_GROUPS } from './settings-catalog';

const KEY = 'payment.stripeSecretKey';

describe('PlatformSettingsService', () => {
  let rows: Map<string, unknown>;
  let audit: any[];
  let tenantRows: any[];
  let tenants: any[];
  const redis = { subscribe: jest.fn(async () => undefined), publish: jest.fn(async () => undefined) };
  const prisma: any = {
    $transaction: (work: Promise<unknown>[]) => Promise.all(work),
    platformSetting: {
      findMany: jest.fn(async () => [...rows].map(([key, value]) => ({ key, value }))),
      upsert: jest.fn(async ({ create }: any) => void rows.set(create.key, create.value)),
      deleteMany: jest.fn(async ({ where }: any) => void rows.delete(where.key)),
    },
    tenantSetting: {
      findMany: jest.fn(async () => tenantRows),
      upsert: jest.fn(async ({ create }: any) => void tenantRows.push(create)),
      deleteMany: jest.fn(async ({ where }: any) => void (tenantRows = tenantRows.filter((row) => row.tenantId !== where.tenantId || row.key !== where.key))),
    },
    tenant: { findMany: jest.fn(async () => tenants) },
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

  it('every service setting has its place in the configuration', () => {
    const sections = Object.values(jest.requireActual<Record<string, any>>('../../config'));
    const config = Object.assign({}, ...sections.map((section) => ({ [String(section.KEY).match(/\((.*)\)/)![1]]: section() })));
    for (const { config: path } of SETTINGS.values()) {
      if (!path) continue;
      const [section, name] = path.split('.');
      expect(Object.keys(config[section] ?? {})).toContain(name);
    }
  });
});
