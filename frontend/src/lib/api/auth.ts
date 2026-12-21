import { api } from './client';
import type { LoginResponse, RegisterData, ForgotPasswordDto, ResetPasswordDto, TwoFactorSetupResponse, VerifyTwoFactorDto, User } from './types';

export const authApi = {
  async login(email: string, password: string, twoFactorCode?: string): Promise<LoginResponse> {
    return api.post('/auth/login', twoFactorCode ? { email, password, twoFactorCode } : { email, password });
  },

  async register(data: RegisterData): Promise<LoginResponse> {
    return api.post('/auth/register', data);
  },

  async logout(allDevices = false): Promise<void> {
    await api.post('/auth/logout', { refreshToken: '', allDevices });
  },

  async refreshUser(): Promise<User> {
    return api.get('/users/me');
  },

  async forgotPassword(data: ForgotPasswordDto): Promise<void> {
    await api.post('/auth/forgot-password', data);
  },

  async resetPassword(data: ResetPasswordDto): Promise<void> {
    await api.post('/auth/reset-password', data);
  },

  async setupTwoFactor(): Promise<TwoFactorSetupResponse> {
    return api.post('/auth/2fa/setup', {});
  },

  async verifyTwoFactor(data: VerifyTwoFactorDto): Promise<void> {
    await api.post('/auth/2fa/verify', data);
  },

  async disableTwoFactor(): Promise<void> {
    await api.post('/auth/2fa/disable', {});
  },

  async getBackupCodes(): Promise<string[]> {
    return api.get('/auth/2fa/backup-codes');
  },

  async regenerateBackupCodes(): Promise<string[]> {
    return api.post('/auth/2fa/backup-codes/regenerate', {});
  },
};