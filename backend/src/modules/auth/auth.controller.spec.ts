import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

// ---------------------------------------------------------------------------
// Plain jest.fn() mock objects in the project's established spec style.
// ---------------------------------------------------------------------------
const mockAuthService = {
  refreshTokens: jest.fn(),
  logout: jest.fn().mockResolvedValue(undefined),
  verifyAccessToken: jest.fn(),
};

const mockConfig = { get: jest.fn() };

// Minimal express-like Response recorder.
function makeRes() {
  const res: any = {
    statusCode: 200,
    cookies: [] as Array<{ name: string; value: string }>,
    cleared: [] as string[],
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
    cookie(name: string, value: string) {
      this.cookies.push({ name, value });
      return this;
    },
    clearCookie(name: string) {
      this.cleared.push(name);
      return this;
    },
  };
  return res;
}

describe('AuthController token handling', () => {
  let controller: AuthController;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    controller = module.get(AuthController);
  });

  // ===================== POST /auth/refresh =====================
  describe('refresh', () => {
    const tokens = { accessToken: 'a', refreshToken: 'r', expiresIn: 900 };

    it('should refresh from the refresh_token httpOnly cookie when no body is sent', async () => {
      mockAuthService.refreshTokens.mockResolvedValueOnce(tokens);

      const res = makeRes();
      await controller.refresh(undefined as never, { cookies: { refresh_token: 'cookie-token' }, ip: '1.2.3.4' } as never, res);

      expect(mockAuthService.refreshTokens).toHaveBeenCalledWith('cookie-token', '1.2.3.4');
      expect(res.cookies.map((c) => c.name)).toEqual(['access_token', 'refresh_token']);
    });

    it('should prefer an explicit body token over the cookie', async () => {
      mockAuthService.refreshTokens.mockResolvedValueOnce(tokens);

      const res = makeRes();
      await controller.refresh(
        { refreshToken: 'body-token' },
        { cookies: { refresh_token: 'cookie-token' }, ip: '1.2.3.4' } as never,
        res,
      );

      expect(mockAuthService.refreshTokens).toHaveBeenCalledWith('body-token', '1.2.3.4');
    });

    it('should reject with 401 when neither body nor cookie carries a refresh token', async () => {
      await expect(
        controller.refresh(undefined as never, { cookies: {}, ip: '1.2.3.4' } as never, makeRes()),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockAuthService.refreshTokens).not.toHaveBeenCalled();
    });

    it('should clear stale session cookies when the refresh token is rejected', async () => {
      mockAuthService.refreshTokens.mockRejectedValueOnce(new UnauthorizedException('Invalid refresh token'));

      const res = makeRes();
      await expect(
        controller.refresh(undefined as never, { cookies: { refresh_token: 'revoked' }, ip: '1.2.3.4' } as never, res),
      ).rejects.toThrow(UnauthorizedException);
      expect(res.cleared).toEqual(['access_token', 'refresh_token']);
    });

    it('should reject an empty-string cookie as missing', async () => {
      await expect(
        controller.refresh(undefined as never, { cookies: { refresh_token: '' }, ip: '1.2.3.4' } as never, makeRes()),
      ).rejects.toThrow(UnauthorizedException);
      expect(mockAuthService.refreshTokens).not.toHaveBeenCalled();
    });
  });

  // ===================== POST /auth/logout =====================
  describe('logout', () => {
    it('should fall back to the refresh_token cookie when the body token is empty', async () => {
      mockAuthService.verifyAccessToken.mockResolvedValue({ jti: 'jti-1' });

      const res = makeRes();
      await controller.logout(
        { refreshToken: '' },
        { headers: {}, cookies: { refresh_token: 'cookie-token', access_token: 'access' }, ip: '1.2.3.4', user: { id: 'user-1' } } as never,
        res,
      );

      expect(mockAuthService.logout).toHaveBeenCalledWith('user-1', 'jti-1', 'cookie-token', false);
      expect(res.cleared).toEqual(['access_token', 'refresh_token']);
    });

    it('should still blacklist the access token when no refresh token is available anywhere', async () => {
      mockAuthService.verifyAccessToken.mockResolvedValue({ jti: 'jti-2' });

      const res = makeRes();
      await controller.logout(
        { refreshToken: '' },
        { headers: {}, cookies: { access_token: 'access' }, ip: '1.2.3.4', user: { id: 'user-1' } } as never,
        res,
      );

      // Empty string is falsy for hashing purposes; logout must not throw.
      expect(mockAuthService.logout).toHaveBeenCalledWith('user-1', 'jti-2', '', false);
      expect(res.cleared).toEqual(['access_token', 'refresh_token']);
    });

    it('should logout even when the access token cannot be verified (no jti to blacklist)', async () => {
      mockAuthService.verifyAccessToken.mockRejectedValueOnce(new Error('expired'));

      const res = makeRes();
      await controller.logout(
        { refreshToken: 'r' },
        { headers: {}, cookies: { access_token: 'bad' }, ip: '1.2.3.4', user: { id: 'user-1' } } as never,
        res,
      );

      expect(mockAuthService.logout).toHaveBeenCalledWith('user-1', '', 'r', false);
    });
  });
});