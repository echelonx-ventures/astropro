import { Test, TestingModule } from '@nestjs/testing';
import { UsersService } from './users.service';
import { PrismaService } from '../../database/prisma.service';
import { ConsentsService } from '../platform-settings/consents.service';
import { DocumentsService } from '../documents/documents.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';

/**
 * Referral-program tunables must come from platform settings, not hard-coded
 * constants: referral.code_prefix, referral.max_uses, referral.code_valid_days
 * and the reward of the default currency.
 */
describe('UsersService referral configurability', () => {
  let service: UsersService;

  const mockPrisma = {
    user: { findUnique: jest.fn(), findMany: jest.fn(), update: jest.fn() },
    referralCode: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    $transaction: jest.fn(),
  };

  let isPasswordOn = true;
  const settingsValues: Record<string, unknown> = {};
  const mockSettings = {
    getNumber: jest.fn(async (key: string, fallback: number) =>
      typeof settingsValues[key] === 'number' ? settingsValues[key] : fallback,
    ),
    getString: jest.fn(async (key: string, fallback: string) =>
      typeof settingsValues[key] === 'string' ? (settingsValues[key] as string) : fallback,
    ),
    getBoolean: jest.fn(async (_key: string, fallback: boolean) => fallback),
    signIn: () => ({ password: isPasswordOn }),
    currencyCodes: () => ['INR', 'JPY'],
    defaultCurrency: (country?: string) => (country === 'JP' ? 'JPY' : 'INR'),
    currency: (code: string) => ({ code, referralReward: settingsValues.reward }),
    requireCurrency: (code: string) => {
      if (!['INR', 'JPY'].includes(code)) throw new Error('not offered');
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    for (const k of Object.keys(settingsValues)) delete settingsValues[k];
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PlatformSettingsService, useValue: mockSettings },
        { provide: DocumentsService, useValue: {} },
        { provide: ConsentsService, useValue: { pending: async () => [] } },
      ],
    }).compile();
    service = module.get(UsersService);
  });

  it('says that there is a password only where it can be used', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u', role: 'CLIENT', passwordHash: 'x' });
    expect(await service.findById('u')).toMatchObject({ hasPassword: true });
    isPasswordOn = false;
    expect(await service.findById('u')).toMatchObject({ hasPassword: false });
    isPasswordOn = true;
  });

  it('creates a referral code with the configured prefix', async () => {
    settingsValues['referral.code_prefix'] = 'STAR';
    mockPrisma.referralCode.findUnique.mockResolvedValue(null);
    mockPrisma.referralCode.create.mockResolvedValue({ id: 'rc-1', code: 'STAR-ABC123' });

    const code = await service.getOrCreateReferralCode('user-1');

    expect(mockPrisma.referralCode.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ code: expect.stringMatching(/^STAR-/) }),
      }),
    );
    expect(code).toBeDefined();
  });

  it('uses the configured max uses when creating a code', async () => {
    settingsValues['referral.max_uses'] = 25;
    mockPrisma.referralCode.findUnique.mockResolvedValue(null);
    mockPrisma.referralCode.create.mockResolvedValue({ id: 'rc-2' });

    await service.getOrCreateReferralCode('user-2');

    expect(mockPrisma.referralCode.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ maxUses: 25 }),
      }),
    );
  });

  it('honours the configured code validity in days', async () => {
    settingsValues['referral.code_valid_days'] = 30;
    mockPrisma.referralCode.findUnique.mockResolvedValue(null);
    mockPrisma.referralCode.create.mockResolvedValue({ id: 'rc-3' });

    await service.getOrCreateReferralCode('user-3');

    const call = mockPrisma.referralCode.create.mock.calls[0][0];
    const created = call.data.expiresAt as Date;
    const days = (created.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThanOrEqual(30);
  });

  it('falls back to built-in defaults when no settings exist', async () => {
    mockPrisma.referralCode.findUnique.mockResolvedValue(null);
    mockPrisma.referralCode.create.mockResolvedValue({ id: 'rc-4' });

    await service.getOrCreateReferralCode('user-4');

    expect(mockPrisma.referralCode.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          maxUses: 100,
          code: expect.stringMatching(/^ASTRO-/),
        }),
      }),
    );
  });

  it('computes referral earnings with the configured reward', async () => {
    settingsValues.reward = 15;
    mockPrisma.referralCode.findUnique.mockResolvedValue({
      id: 'rc-5',
      userId: 'user-5',
      code: 'ASTRO-XYZ',
      usageCount: 2,
      maxUses: 100,
    });
    mockPrisma.user.findMany.mockResolvedValue([
      { id: 'u1' },
      { id: 'u2' },
    ]);

    const stats = await service.getReferralStats('user-5');

    expect(stats).toMatchObject({ totalEarned: 30, currency: 'INR' });
    expect(stats.maxUses).toBe(100);
    expect(stats.remainingUses).toBe(98);
  });

  it('saves every profile field the settings page offers', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', currency: null, country: 'JP' });
    await service.update('u1', { firstName: ' Ann ', lastName: 'Lee', timezone: 'Asia/Kolkata', locale: 'hi', currency: 'INR', country: 'IN' });
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { firstName: 'Ann', lastName: 'Lee', phone: undefined, timezone: 'Asia/Kolkata', locale: 'hi', currency: 'INR', country: 'IN' },
    });
  });

  it('shows the currency of the country, and saves another only as a choice of their own', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', currency: null, country: 'JP' });
    expect(await service.findById('u1')).toMatchObject({ currency: 'JPY', country: 'JP' });
    await service.update('u1', { currency: 'JPY' });
    expect(mockPrisma.user.update.mock.calls[0][0].data.currency).toBeUndefined();
    await expect(service.update('u1', { currency: 'EUR' })).rejects.toThrow('not offered');
    // One that was switched off later.
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', currency: 'EUR', country: null });
    expect(await service.findById('u1')).toMatchObject({ currency: 'INR' });
  });
});
describe('UsersService.setAvatar', () => {
  const documents = {
    storeAvatar: jest.fn().mockResolvedValue('/users/avatars/new.jpg'),
    avatarFiles: jest.fn((url: string | null) => (url ? [url] : [])),
    removeFiles: jest.fn(),
  };
  const prisma = { user: { findUniqueOrThrow: jest.fn(), update: jest.fn() } };
  const service = new UsersService(prisma as any, {} as any, documents as any, {} as any);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findUniqueOrThrow.mockResolvedValue({ avatarUrl: 'old' });
  });

  it('saves the new picture, then removes the old file', async () => {
    await expect(service.setAvatar('u1', Buffer.from('x'))).resolves.toEqual({ avatarUrl: '/users/avatars/new.jpg' });
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { avatarUrl: '/users/avatars/new.jpg' } });
    expect(documents.removeFiles).toHaveBeenCalledWith(['old']);
  });

  it('keeps the old picture when the new one is refused', async () => {
    documents.storeAvatar.mockRejectedValueOnce(new Error('virus'));
    await expect(service.setAvatar('u1', Buffer.from('x'))).rejects.toThrow('virus');
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(documents.removeFiles).not.toHaveBeenCalled();
  });

  it('removes the picture', async () => {
    await expect(service.setAvatar('u1', null)).resolves.toEqual({ avatarUrl: null });
    expect(documents.storeAvatar).not.toHaveBeenCalled();
    expect(documents.removeFiles).toHaveBeenCalledWith(['old']);
  });
});
