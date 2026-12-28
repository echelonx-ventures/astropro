import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, ForbiddenException, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { SignIn } from '../platform-settings/platform-settings.service';
import { SignInCodes } from './sign-in-codes.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';

// By id or by email: the tests do not care which.
const userLookup = jest.fn();

// ---------------------------------------------------------------------------
// Plain jest.fn() mock objects. Cast into providers; referenced directly in
// assertions so no Prisma/Redis concrete types leak into the test typings.
// ---------------------------------------------------------------------------
const mockPrisma: {
  user: { findUnique: jest.Mock; findFirst: jest.Mock; findUniqueOrThrow: jest.Mock; update: jest.Mock; updateMany: jest.Mock; create: jest.Mock };
  oauthAccount: { findFirst: jest.Mock; update: jest.Mock; create: jest.Mock };
  refreshToken: { findUnique: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  auditLog: { create: jest.Mock };
  passwordResetToken: { findUnique: jest.Mock };
  $transaction: jest.Mock;
  platform: { tenantInvitation: { findFirst: jest.Mock } };
} = {
  user: { findUnique: userLookup, findFirst: userLookup, findUniqueOrThrow: jest.fn(), update: jest.fn(), updateMany: jest.fn(), create: jest.fn() },
  oauthAccount: { findFirst: jest.fn(), update: jest.fn(), create: jest.fn() },
  refreshToken: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  auditLog: { create: jest.fn().mockResolvedValue(undefined) },
  passwordResetToken: { findUnique: jest.fn() },
  $transaction: jest.fn(),
  platform: { tenantInvitation: { findFirst: jest.fn().mockResolvedValue(null) } },
};

const mockRedis = {
  get: jest.fn(),
  setex: jest.fn().mockResolvedValue(undefined),
  del: jest.fn().mockResolvedValue(undefined),
  ttl: jest.fn(),
  increment: jest.fn().mockResolvedValue(1),
  take: jest.fn(),
};

const mockJwt = { signAsync: jest.fn(), verifyAsync: jest.fn() };
const mockPassword = { hash: jest.fn(), verify: jest.fn(), isOutdated: jest.fn().mockReturnValue(false) };
const mockSession = {
  createRefreshToken: jest.fn().mockResolvedValue(undefined),
  revokeTokenChain: jest.fn().mockResolvedValue(undefined),
  verifyTotp: jest.fn(),
  generateTotpSecret: jest.fn().mockResolvedValue({
    secret: 'JBSWY3DPEHPK3PXP',
    otpauthUrl: 'otpauth://totp/test',
    backupCodes: ['AAAA', 'BBBB', 'CCCC', 'DDDD'],
  }),
};
const mockConfig = { get: jest.fn() };
const mockNotifications = { queueMessage: jest.fn().mockResolvedValue(undefined), queueDirect: jest.fn().mockResolvedValue(undefined) };
const mockCrypto = {
  encrypt: jest.fn((plain: string) => ({ iv: 'test-iv', tag: 'test-tag', data: Buffer.from(plain).toString('base64') })),
  decrypt: jest.fn((encrypted: any) => Buffer.from(encrypted.data, 'base64').toString('utf8')),
};

const mockCodes = { create: jest.fn().mockResolvedValue('123456'), use: jest.fn().mockResolvedValue(undefined) };
let signIn: SignIn;
const everyWay: SignIn = { password: true, google: true, emailCode: true, phone: true, phonePrefixes: ['+91'], registration: true, byInvitation: false };

const mockTx = {
  oauthAccount: { deleteMany: jest.fn() },
  passwordResetToken: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  user: { create: jest.fn(), update: jest.fn() },
  userPreferences: { create: jest.fn().mockResolvedValue(undefined) },
  consent: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
};

// ---------------------------------------------------------------------------
// Factories
// ---------------------------------------------------------------------------
function makeUser(overrides: Record<string, unknown> = {}): any {
  return {
    id: uuidv4(),
    email: 'test@example.com',
    passwordHash: 'hashed-password',
    firstName: 'Test',
    lastName: 'User',
    phone: null,
    timezone: 'UTC',
    locale: 'en',
    currency: 'USD',
    role: 'CLIENT',
    status: 'ACTIVE',
    avatarUrl: null,
    lastLoginAt: null,
    twoFactorEnabled: false,
    twoFactorSecret: null,
    ...overrides,
  };
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

// Helper to create an encrypted TOTP secret for test data
function encryptedSecret(plainSecret: string): string {
  return JSON.stringify({ iv: 'test-iv', tag: 'test-tag', data: Buffer.from(plainSecret).toString('base64') });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    jest.clearAllMocks();
    signIn = { ...everyWay };
    userLookup.mockReset();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: RedisService, useValue: mockRedis },
        { provide: JwtService, useValue: mockJwt },
        { provide: PasswordService, useValue: mockPassword },
        { provide: SessionService, useValue: mockSession },
        { provide: ConfigService, useValue: mockConfig },
        { provide: NotificationsService, useValue: mockNotifications },
        { provide: CryptoService, useValue: mockCrypto },
        { provide: SignInCodes, useValue: mockCodes },
        { provide: PlatformSettingsService, useValue: { signIn: () => signIn, legalText: () => ({ text: null, version: 'v1' }), countries: () => [], requireCurrency: () => undefined } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);

    // Default stubs used by generateTokenPair
    mockConfig.get.mockImplementation((key: string) => (key === 'jwt.accessExpirationSeconds' ? 900 : undefined));
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) => cb(mockTx));
  });

  // ===================== register =====================
  describe('register', () => {
    const dto = {
      email: 'Test@Example.com',
      password: 'Str0ng!Pass',
      firstName: 'Test',
      lastName: 'User',
      consentTerms: true,
      consentPrivacy: true,
    } as any;

    const ipAddress = '192.168.1.1';
    const userAgent = 'test-agent';

    it('should throw ConflictException when email already exists', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser());

      await expect(service.register(dto, ipAddress, userAgent)).rejects.toThrow(ConflictException);
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'test@example.com' },
      });
    });

    it('should throw BadRequestException when consents are missing', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      const badDto = { ...dto, consentTerms: false };
      await expect(service.register(badDto, ipAddress, userAgent)).rejects.toThrow(BadRequestException);
    });

    it('should create user, preferences, consents and return tokens', async () => {
      const user = makeUser();
      const accessToken = 'access-token-' + uuidv4();
      mockJwt.signAsync.mockResolvedValueOnce(accessToken);
      mockPassword.hash.mockResolvedValueOnce('hashed-password');
      mockTx.user.create.mockResolvedValueOnce(user);

      const result = await service.register(dto, ipAddress, userAgent);

      expect(result.user.id).toBe(user.id);
      expect(result.tokens.accessToken).toBe(accessToken);
      expect(result.tokens.refreshToken).toEqual(expect.any(String));
      expect(result.tokens.expiresIn).toBe(900);
      expect(mockPassword.hash).toHaveBeenCalledWith('Str0ng!Pass');
      expect(mockTx.consent.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ consentType: 'TERMS_OF_SERVICE' }),
          expect.objectContaining({ consentType: 'PRIVACY_POLICY' }),
        ]),
      });
      expect(mockSession.createRefreshToken).toHaveBeenCalledWith(
        user.id,
        expect.any(String),
        ipAddress,
        userAgent,
      );
    });
  });

  // ===================== email address =====================
  describe('confirming the email address', () => {
    const user = makeUser({ emailVerifiedAt: null });

    it('sends a link that confirms exactly the address it was sent to', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(user);
      await service.resendVerificationEmail(user.id);

      const [, template, data] = mockNotifications.queueMessage.mock.calls.at(-1);
      expect(template).toBe('verify_email');
      const token = new URL(data.link).searchParams.get('token')!;
      const [key, , stored] = mockRedis.setex.mock.calls.at(-1);
      expect(key).toBe(`verify_email:${createHash('sha256').update(token).digest('hex')}`);

      mockRedis.get.mockResolvedValueOnce(stored);
      mockPrisma.user.updateMany.mockResolvedValueOnce({ count: 1 });
      await service.verifyEmail(token);
      expect(mockRedis.get).toHaveBeenLastCalledWith(key);
      expect(mockPrisma.user.updateMany).toHaveBeenLastCalledWith({
        where: { id: user.id, email: user.email, emailVerifiedAt: null },
        data: { emailVerifiedAt: expect.any(Date) },
      });
      expect(mockNotifications.queueMessage.mock.calls.at(-1)[1]).toBe('welcome');
    });

    it('refuses an unknown or expired link', async () => {
      mockRedis.get.mockResolvedValueOnce(null);
      await expect(service.verifyEmail('nope')).rejects.toThrow(BadRequestException);
    });

    it('sends nothing when the address is confirmed already', async () => {
      mockNotifications.queueMessage.mockClear();
      mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser({ emailVerifiedAt: new Date() }));
      await service.resendVerificationEmail(user.id);
      expect(mockNotifications.queueMessage).not.toHaveBeenCalled();
    });
  });

  // ===================== login =====================
  describe('login', () => {
    const dto = { email: 'test@example.com', password: 'correct-password' } as any;
    const ipAddress = '10.0.0.1';

    it('should throw UnauthorizedException for unknown email', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.login(dto, ipAddress)).rejects.toThrow(UnauthorizedException);
    });

    it('should throw ForbiddenException for inactive account', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser({ status: 'SUSPENDED' }));
      mockPassword.verify.mockResolvedValueOnce(true);
      await expect(service.login(dto, ipAddress)).rejects.toThrow(ForbiddenException);
    });

    it('should throw UnauthorizedException when user has no passwordHash', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser({ passwordHash: null }));
      await expect(service.login(dto, ipAddress)).rejects.toThrow(UnauthorizedException);
    });

    it('refuses the sixth try without looking at the password', async () => {
      const user = makeUser();
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockRedis.increment.mockResolvedValueOnce(6);
      mockRedis.ttl.mockResolvedValueOnce(120);

      await expect(service.login(dto, ipAddress)).rejects.toThrow('Try again in 2 minutes');
      expect(mockRedis.increment).toHaveBeenCalledWith(`failed_login:${user.id}`, 1800);
      expect(mockPassword.verify).not.toHaveBeenCalled();
    });

    it('counts a try before it checks the password, and keeps the count when it is wrong', async () => {
      const user = makeUser();
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockPassword.verify.mockResolvedValueOnce(false);

      await expect(service.login(dto, ipAddress)).rejects.toThrow(UnauthorizedException);
      expect(mockRedis.increment.mock.invocationCallOrder[0]).toBeLessThan(mockPassword.verify.mock.invocationCallOrder[0]);
      expect(mockRedis.del).not.toHaveBeenCalled();
    });

    it('hashes an old password again, unless it was changed meanwhile', async () => {
      const user = makeUser({ twoFactorEnabled: true });
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockPassword.verify.mockResolvedValueOnce(true);
      mockPassword.isOutdated.mockReturnValueOnce(true);
      mockPassword.hash.mockResolvedValueOnce('stronger');

      await service.login(dto, ipAddress);
      expect(mockPrisma.user.updateMany).toHaveBeenLastCalledWith({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: 'stronger' },
      });
    });

    it('should return requiresTwoFactor when 2FA enabled and no code provided', async () => {
      const user = makeUser({ twoFactorEnabled: true, twoFactorSecret: encryptedSecret('base32secret') });
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockPassword.verify.mockResolvedValueOnce(true);

      const result = await service.login(dto, ipAddress);
      expect(result).toEqual({ requiresTwoFactor: true });
    });

    it('should throw UnauthorizedException for invalid 2FA code', async () => {
      const user = makeUser({ twoFactorEnabled: true, twoFactorSecret: encryptedSecret('base32secret') });
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockPassword.verify.mockResolvedValueOnce(true);
      mockSession.verifyTotp.mockResolvedValueOnce(false);

      const dto2FA = { ...dto, twoFactorCode: '123456' };
      await expect(service.login(dto2FA, ipAddress)).rejects.toThrow(UnauthorizedException);
      expect(mockSession.verifyTotp).toHaveBeenCalledWith('base32secret', '123456');
    });

    it('should return user and tokens on successful login', async () => {
      const user = makeUser();
      const accessToken = 'access-token-' + uuidv4();
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockPassword.verify.mockResolvedValueOnce(true);
      mockPrisma.user.update.mockResolvedValueOnce({ ...user, lastLoginAt: new Date() });
      mockJwt.signAsync.mockResolvedValueOnce(accessToken);

      const result = await service.login(dto, ipAddress);

      expect(result).toHaveProperty('user');
      expect(result).toHaveProperty('tokens');
      expect((result as any).tokens.accessToken).toBe(accessToken);
      expect(mockSession.createRefreshToken).toHaveBeenCalledWith(user.id, expect.any(String), ipAddress, undefined);
      expect(mockRedis.del).toHaveBeenCalledWith(`failed_login:${user.id}`);
    });
  });

  // ===================== refreshTokens =====================
  describe('refreshTokens', () => {
    const userId = uuidv4();
    const refreshToken = 'valid-refresh-token';
    const tokenHash = hashToken(refreshToken);

    it('should throw UnauthorizedException when stored token not found', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce(null);
      await expect(service.refreshTokens(refreshToken, '')).rejects.toThrow(UnauthorizedException);
    });

    const revoked = (secondsAgo: number, replacedByTokenHash: string | null) => ({
      tokenHash,
      userId,
      expiresAt: new Date(Date.now() + 86400000),
      revokedAt: new Date(Date.now() - secondsAgo * 1000),
      replacedByTokenHash,
    });

    it('should end every session when an exchanged token is used again later', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce(revoked(60, 'next'));
      await expect(service.refreshTokens(refreshToken, '')).rejects.toThrow(UnauthorizedException);
      expect(mockSession.revokeTokenChain).toHaveBeenCalledWith(userId);
    });

    it('should leave other sessions alone when the token was revoked by a logout or password change', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce(revoked(60, null));
      await expect(service.refreshTokens(refreshToken, '')).rejects.toThrow(UnauthorizedException);
      expect(mockSession.revokeTokenChain).not.toHaveBeenCalled();
    });

    it('should serve two refreshes at the same moment', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce(revoked(1, 'next'));
      mockJwt.signAsync.mockResolvedValueOnce('access');
      expect(await service.refreshTokens(refreshToken, '')).toHaveProperty('refreshToken');
      expect(mockSession.revokeTokenChain).not.toHaveBeenCalled();
    });

    it('should throw when token has expired', async () => {
      const past = new Date(Date.now() - 86400000);
      const stored = { tokenHash, userId, expiresAt: past, revokedAt: null, replacedByTokenHash: null };
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce(stored);

      await expect(service.refreshTokens(refreshToken, '')).rejects.toThrow(UnauthorizedException);
    });

    it('should rotate token and return new pair', async () => {
      const stored = { tokenHash, userId, expiresAt: new Date(Date.now() + 86400000), revokedAt: null, replacedByTokenHash: null };
      const accessToken = 'access-token-' + uuidv4();
      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce(stored);
      mockJwt.signAsync.mockResolvedValueOnce(accessToken);

      const result = await service.refreshTokens(refreshToken, '192.168.1.1');

      expect(result.accessToken).toBe(accessToken);
      expect(result.refreshToken).toEqual(expect.any(String));
      expect(result.refreshToken).not.toBe(refreshToken); // rotation: new token
      expect(mockPrisma.refreshToken.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tokenHash },
          data: expect.objectContaining({
            revokedAt: expect.any(Date),
            replacedByTokenHash: expect.any(String),
          }),
        }),
      );
      expect(mockSession.createRefreshToken).toHaveBeenCalledWith(userId, result.refreshToken, '192.168.1.1');
    });
  });

  // ===================== logout =====================
  describe('logout', () => {
    const userId = uuidv4();
    const jti = uuidv4();
    const refreshToken = 'some-refresh-token';

    it('should blacklist access token and revoke refresh token', async () => {
      mockPrisma.refreshToken.updateMany.mockResolvedValueOnce({ count: 1 });

      await service.logout(userId, jti, refreshToken);

      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: hashToken(refreshToken), userId },
        data: { revokedAt: expect.any(Date) },
      });
      expect(mockRedis.setex).toHaveBeenCalledWith(`blacklist:token:${jti}`, 900, '1');
    });

    it('should revoke entire token chain when allDevices = true', async () => {
      await service.logout(userId, jti, refreshToken, true);

      expect(mockSession.revokeTokenChain).toHaveBeenCalledWith(userId);
      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();
      expect(mockRedis.setex).toHaveBeenCalledWith(`blacklist:token:${jti}`, 900, '1');
    });
  });

  // ===================== verifyAccessToken =====================
  describe('verifyAccessToken', () => {
    it('should return decoded payload', async () => {
      const payload = { jti: uuidv4(), sub: uuidv4() };
      mockJwt.verifyAsync.mockResolvedValueOnce(payload);

      const result = await service.verifyAccessToken('some-token');
      expect(result).toEqual(payload);
      expect(mockJwt.verifyAsync).toHaveBeenCalledWith('some-token');
    });
  });

  // ===================== 2FA =====================
  describe('setupTwoFactor', () => {
    it('should generate secret and backup codes', async () => {
      const user = makeUser();
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockSession.generateTotpSecret.mockResolvedValueOnce({
        secret: 'JBSWY3DPEHPK3PXP',
        otpauthUrl: 'otpauth://totp/test',
        backupCodes: ['AAAA', 'BBBB'],
      });
      mockPrisma.user.update.mockResolvedValueOnce(undefined);

      const result = await service.setupTwoFactor(user.id);
      expect(result.secret).toBe('JBSWY3DPEHPK3PXP');
      expect(result.backupCodes).toHaveLength(2);
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: user.id },
          data: expect.objectContaining({
            twoFactorSecret: expect.any(String), // Now encrypted JSON
            twoFactorBackupCodes: expect.any(String),
          }),
        }),
      );
    });

    it('should throw BadRequest when already enabled', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(
        makeUser({ twoFactorEnabled: true }),
      );
      await expect(service.setupTwoFactor('uid')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('verifyTwoFactor', () => {
    it('should enable 2FA on valid code', async () => {
      const user = makeUser({ twoFactorSecret: encryptedSecret('base32secret') });
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockSession.verifyTotp.mockResolvedValueOnce(true);
      mockPrisma.user.update.mockResolvedValueOnce(undefined);

      const result = await service.verifyTwoFactor(user.id, '123456');
      expect(result.enabled).toBe(true);
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ twoFactorEnabled: true }),
        }),
      );
    });

    it('should throw on invalid code', async () => {
      const user = makeUser({ twoFactorSecret: encryptedSecret('base32secret') });
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockSession.verifyTotp.mockResolvedValueOnce(false);

      await expect(service.verifyTwoFactor(user.id, '000000')).rejects.toThrow(BadRequestException);
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('disableTwoFactor', () => {
    it('should disable 2FA with valid TOTP code', async () => {
      const user = makeUser({
        twoFactorEnabled: true,
        twoFactorSecret: encryptedSecret('base32secret'),
      });
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockSession.verifyTotp.mockResolvedValueOnce(true);
      mockPrisma.user.update.mockResolvedValueOnce(undefined);

      const result = await service.disableTwoFactor(user.id, '123456');
      expect(result.disabled).toBe(true);
    });

    it('should keep 2FA on after a wrong code', async () => {
      const user = makeUser({ twoFactorEnabled: true, twoFactorSecret: encryptedSecret('base32secret') });
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockSession.verifyTotp.mockResolvedValueOnce(false);

      await expect(service.disableTwoFactor(user.id, '000000')).rejects.toThrow(BadRequestException);
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });

    it('should throw when 2FA is not enabled', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser());
      await expect(
        service.disableTwoFactor('uid', '123456'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ===================== second factor at login =====================
  describe('login with 2FA', () => {
    const twoFactorUser = () =>
      makeUser({
        twoFactorEnabled: true,
        twoFactorSecret: encryptedSecret('base32secret'),
        twoFactorBackupCodes: JSON.stringify([hashToken('AB12CD34EF'), hashToken('0011223344')]),
      });
    const login = (twoFactorCode: string) =>
      service.login({ email: 'test@example.com', password: 'p', twoFactorCode } as any, '10.0.0.1');

    it('accepts a backup code and uses it up', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(twoFactorUser());
      mockPassword.verify.mockResolvedValueOnce(true);
      mockPrisma.user.updateMany.mockResolvedValueOnce({ count: 1 });

      expect(await login('ab12-cd34-ef')).toHaveProperty('tokens');
      expect(mockPrisma.user.updateMany.mock.calls[0][0].data.twoFactorBackupCodes).toBe(
        JSON.stringify([hashToken('0011223344')]),
      );
    });

    it('stops checking codes after five attempts', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(twoFactorUser());
      mockPassword.verify.mockResolvedValueOnce(true);
      mockRedis.increment.mockResolvedValueOnce(1).mockResolvedValueOnce(6); // The password, then the code.

      await expect(login('123456')).rejects.toThrow('Too many wrong codes');
      expect(mockSession.verifyTotp).not.toHaveBeenCalled();
    });
  });

  // ===================== Google =====================
  describe('validateOAuthUser', () => {
    const google = {
      provider: 'google',
      providerId: 'g-1',
      email: 'Test@example.com',
      emailVerified: true,
      firstName: 'Test',
      lastName: 'User',
      accessToken: 'at',
    };

    it('does not join an account whose address was never verified', async () => {
      mockPrisma.oauthAccount.findFirst.mockResolvedValueOnce(null);
      mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser({ emailVerifiedAt: null }));
      expect(await service.validateOAuthUser(google)).toEqual({ error: 'oauth_link_required' });
      expect(mockPrisma.oauthAccount.create).not.toHaveBeenCalled();
    });

    it('refuses an address Google has not verified', async () => {
      mockPrisma.oauthAccount.findFirst.mockResolvedValueOnce(null);
      expect(await service.validateOAuthUser({ ...google, emailVerified: false })).toEqual({ error: 'oauth_unverified' });
    });

    it('refuses a suspended account and asks for the second factor where it is on', async () => {
      mockPrisma.oauthAccount.findFirst.mockResolvedValueOnce({ id: 'o', user: makeUser({ status: 'SUSPENDED' }) });
      expect(await service.validateOAuthUser(google)).toEqual({ error: 'account_inactive' });
      mockPrisma.oauthAccount.findFirst.mockResolvedValueOnce({ id: 'o', user: makeUser({ twoFactorEnabled: true }) });
      expect(await service.validateOAuthUser(google)).toEqual({ twoFactorToken: expect.any(String) });
      expect(mockSession.createRefreshToken).not.toHaveBeenCalled();
    });

    it('links only to the signed-in account, and not when Google belongs to another', async () => {
      mockJwt.verifyAsync.mockResolvedValue({ sub: 'me' });
      mockPrisma.oauthAccount.findFirst.mockResolvedValueOnce(null);
      expect(await service.validateOAuthUser(google, { linkAccessToken: 'jwt' })).toEqual({ linked: true });
      mockPrisma.oauthAccount.findFirst.mockResolvedValueOnce({ id: 'o', userId: 'other', user: makeUser() });
      expect(await service.validateOAuthUser(google, { linkAccessToken: 'jwt' })).toMatchObject({ error: 'oauth_in_use' });
    });
  });

  describe('changePassword', () => {
    it('needs the current password', async () => {
      mockPrisma.user.findUniqueOrThrow.mockResolvedValueOnce(makeUser());
      mockPassword.verify.mockResolvedValueOnce(false);
      await expect(service.changePassword('uid', 'wrong', 'New!Passw0rd')).rejects.toThrow(BadRequestException);
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });
  });
  describe('ways to sign in', () => {
    it('refuses everything about passwords where they are off', async () => {
      signIn = { ...everyWay, password: false };
      const refused = 'not available here';
      await expect(service.login({ email: 'a@b.co', password: 'x' } as any)).rejects.toThrow(refused);
      await expect(service.register({ email: 'a@b.co' } as any)).rejects.toThrow(refused);
      await expect(service.forgotPassword('a@b.co')).rejects.toThrow(refused);
      await expect(service.resetPassword('token', 'x')).rejects.toThrow(refused);
      await expect(service.changePassword('uid', 'x', 'y')).rejects.toThrow(refused);
      // An account can still be deleted, though nobody remembers its password.
      mockPrisma.user.findUnique.mockResolvedValueOnce(makeUser());
      await expect(service.confirmIdentity('uid')).resolves.toBeUndefined();
    });

    it('refuses codes by the way that is off', async () => {
      signIn = { ...everyWay, emailCode: false };
      await expect(service.requestCode('a@b.co')).rejects.toThrow('not available here');
      await expect(service.useCode('a@b.co', '123456')).rejects.toThrow('not available here');
      signIn = { ...everyWay, phone: false };
      await expect(service.requestCode('+919876543210')).rejects.toThrow('not available here');
      await expect(service.requestPhoneCode('uid', '+919876543210')).rejects.toThrow('not available here');
      expect(mockCodes.create).not.toHaveBeenCalled();
    });

    it('sends codes only to numbers of the allowed countries', async () => {
      await expect(service.requestCode('+14155550100')).rejects.toThrow('from this country');
      await expect(service.requestCode('12')).rejects.toThrow('country code');
      mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'u' });
      await service.requestCode('098765 43210', 'hi');
      expect(mockNotifications.queueDirect).toHaveBeenCalledWith({ phone: '+919876543210' }, 'sign_in_code', { code: '123456', minutes: 10 }, 'hi');
    });

    it('says the same about an unknown address where nobody can join, but sends nothing', async () => {
      signIn = { ...everyWay, registration: false };
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      await expect(service.requestCode('+919876543210')).resolves.toBeUndefined();
      expect(mockCodes.create).not.toHaveBeenCalled();
      await expect(service.useCode('+919876543210', '123456')).rejects.toThrow('New accounts cannot be created');
    });

    it('signs in with a right code, and asks for the second factor first', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce(makeUser({ emailVerifiedAt: new Date() }));
      expect(await service.useCode('Test@Example.com', '123456')).toMatchObject({ tokens: expect.any(Object) });
      expect(mockCodes.use).toHaveBeenLastCalledWith('sign_in', 'test@example.com', '123456');

      mockSession.createRefreshToken.mockClear();
      const user = makeUser({ emailVerifiedAt: new Date(), twoFactorEnabled: true });
      mockPrisma.user.findFirst.mockResolvedValueOnce(user);
      expect(await service.useCode('test@example.com', '123456')).toEqual({ twoFactorToken: expect.any(String) });
      expect(mockSession.createRefreshToken).not.toHaveBeenCalled();
      expect(mockRedis.setex.mock.calls.at(-1)[2]).toBe(`emailCode:${user.id}`);
    });

    it('lets nobody in after a wrong code, or into a suspended account', async () => {
      mockCodes.use.mockRejectedValueOnce(new BadRequestException('wrong'));
      await expect(service.useCode('a@b.co', '000000')).rejects.toThrow('wrong');
      mockPrisma.user.findFirst.mockResolvedValueOnce(makeUser({ status: 'SUSPENDED' }));
      await expect(service.useCode('a@b.co', '123456')).rejects.toThrow('not active');
      expect(mockSession.createRefreshToken).not.toHaveBeenCalled();
    });

    it('shuts out whoever made the account when the owner of the address turns up', async () => {
      const user = makeUser({ emailVerifiedAt: null });
      mockPrisma.user.findFirst.mockResolvedValueOnce(user);
      mockTx.user.update.mockResolvedValue({ ...user, passwordHash: null, emailVerifiedAt: new Date() });
      expect(await service.useCode(user.email, '123456')).toMatchObject({ passwordRemoved: true });
      expect(mockTx.oauthAccount.deleteMany).toHaveBeenCalledWith({ where: { userId: user.id } });
      expect(mockTx.user.update).toHaveBeenCalledWith({ where: { id: user.id }, data: { signInPhone: null, passwordHash: null } });
      expect(mockSession.revokeTokenChain).toHaveBeenCalledWith(user.id);
    });

    it('does the same when they reset the password, but leaves a confirmed account as it is', async () => {
      const link = (emailVerifiedAt: Date | null) => ({ userId: 'u', usedAt: null, expiresAt: new Date(Date.now() + 1000), user: { emailVerifiedAt } });
      mockPrisma.passwordResetToken.findUnique.mockResolvedValueOnce(link(new Date()));
      await service.resetPassword('token', 'x');
      expect(mockTx.oauthAccount.deleteMany).not.toHaveBeenCalled();
      mockPrisma.passwordResetToken.findUnique.mockResolvedValueOnce(link(null));
      await service.resetPassword('token', 'x');
      expect(mockTx.oauthAccount.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u' } });
      expect(mockTx.user.update).toHaveBeenCalledWith({ where: { id: 'u' }, data: { signInPhone: null, passwordHash: null } });
    });

    it('creates an account only with the token of a right code, once', async () => {
      const dto = { token: 't', firstName: 'A', lastName: 'B', consentTerms: true, consentPrivacy: true, email: 'New@b.co' } as any;
      mockRedis.get.mockResolvedValueOnce(null);
      await expect(service.registerWithCode(dto)).rejects.toThrow('ask for a new code');

      mockRedis.get.mockResolvedValue(JSON.stringify({ phone: '+919876543210' }));
      mockPrisma.user.findFirst.mockResolvedValueOnce(makeUser());
      await expect(service.registerWithCode(dto)).rejects.toThrow('already an account');
      mockPrisma.user.findFirst.mockResolvedValue(null);
      await expect(service.registerWithCode({ ...dto, email: undefined })).rejects.toThrow('enter your email');
      await expect(service.registerWithCode({ ...dto, consentTerms: false })).rejects.toThrow('must accept');
      mockRedis.take.mockResolvedValueOnce(null);
      await expect(service.registerWithCode(dto)).rejects.toThrow('ask for a new code');
      expect(mockTx.user.create).not.toHaveBeenCalled();

      mockRedis.take.mockResolvedValueOnce('x');
      mockTx.user.create.mockResolvedValueOnce(makeUser());
      await service.registerWithCode(dto);
      const { data } = mockTx.user.create.mock.calls[0][0];
      expect(data).toMatchObject({ email: 'new@b.co', signInPhone: '+919876543210', passwordHash: null });
      expect(data.emailVerifiedAt).toBeUndefined(); // Only the number is proven.
      mockRedis.get.mockReset();
    });

    it('says that there is an account when two sign-ups come at the same moment', async () => {
      const taken = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      const details = { email: 'a@b.co', password: 'x', firstName: 'A', lastName: 'B', consentTerms: true, consentPrivacy: true } as any;
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockTx.user.create.mockRejectedValueOnce(taken);
      await expect(service.register(details)).rejects.toThrow(ConflictException);
      mockTx.user.create.mockRejectedValueOnce(new Error('database away'));
      await expect(service.register(details)).rejects.toThrow('database away');

      mockPrisma.oauthAccount.findFirst.mockResolvedValueOnce(null);
      mockTx.user.create.mockRejectedValueOnce(taken);
      const google = { provider: 'google', providerId: 'g', email: 'n@b.co', emailVerified: true, firstName: 'N', lastName: 'B', accessToken: 'at' };
      expect(await service.validateOAuthUser(google)).toEqual({ error: 'oauth_failed' });

      mockPrisma.user.update.mockRejectedValueOnce(taken);
      await expect(service.addPhone('me', '+919876543210', '123456')).rejects.toThrow('Another account');
    });

    it('creates no account with Google where nobody can join', async () => {
      signIn = { ...everyWay, registration: false };
      mockPrisma.oauthAccount.findFirst.mockResolvedValueOnce(null);
      mockPrisma.user.findFirst.mockResolvedValueOnce(null);
      const google = { provider: 'google', providerId: 'g', email: 'n@b.co', emailVerified: true, firstName: 'N', lastName: 'B', accessToken: 'at' };
      expect(await service.validateOAuthUser(google)).toEqual({ error: 'registration_closed' });
    });

    it('adds a number that no other account has, and keeps the last way to sign in', async () => {
      mockPrisma.user.findFirst.mockResolvedValueOnce({ id: 'other' });
      await expect(service.addPhone('me', '+919876543210', '123456')).rejects.toThrow('Another account');
      expect(mockCodes.use).toHaveBeenLastCalledWith('add_phone:me', '+919876543210', '123456');
      signIn = { ...everyWay, password: false, google: false, emailCode: false };
      await expect(service.removePhone('me')).rejects.toThrow('only way');
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });
  });
});
