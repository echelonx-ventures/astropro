import { api } from './client';
import type { LoginResponse, RegisterData, ForgotPasswordDto, ResetPasswordDto, TwoFactorSetupResponse, VerifyTwoFactorDto, User } from './types';

export const authApi = {
  async login(email: string, password: string, twoFactorCode?: string): Promise<LoginResponse> {
    return api.post('/auth/login', twoFactorCode ? { email, password, twoFactorCode } : { email, password });
  },

  async register(data: RegisterData): Promise<LoginResponse> {
    return api.post('/auth/register', data);
  },

  /** `to`: an email address or a mobile number. */
  async requestCode(to: string, language: string): Promise<void> {
    await api.post('/auth/code', { to, language });
  },

  /** Signs in, or gives a token for registerWithCode to somebody without an account. */
  async useCode(to: string, code: string): Promise<Partial<LoginResponse> & { signUpToken?: string; passwordRemoved?: boolean }> {
    return api.post('/auth/code/verify', { to, code });
  },

  async registerWithCode(data: Omit<RegisterData, 'email' | 'password' | 'phone'> & { token: string; email?: string }): Promise<LoginResponse> {
    return api.post('/auth/code/register', data);
  },

  async requestPhoneCode(to: string, language: string): Promise<void> {
    await api.post('/users/me/phone/code', { to, language });
  },

  async addPhone(to: string, code: string): Promise<void> {
    await api.post('/users/me/phone', { to, code });
  },

  async removePhone(): Promise<void> {
    await api.delete('/users/me/phone');
  },

  /** By page, the version that was shown. */
  async acceptConsents(versions: Record<string, string>): Promise<void> {
    await api.post('/users/me/consents', versions);
  },

  async logout(allDevices = false): Promise<void> {
    await api.post('/auth/logout', { refreshToken: '', allDevices });
  },

  async refreshUser(): Promise<User> {
    return api.get('/users/me');
  },

  async updateProfile(
    data: Partial<Pick<User, 'firstName' | 'lastName' | 'timezone' | 'locale' | 'currency' | 'country'>>,
  ): Promise<User> {
    return api.patch('/users/me', data);
  },

  async uploadAvatar(picture: Blob): Promise<void> {
    const form = new FormData();
    form.append('file', picture, 'avatar.jpg');
    await api.upload('/users/me/avatar', form);
  },

  async removeAvatar(): Promise<void> {
    await api.delete('/users/me/avatar');
  },

  async forgotPassword(data: ForgotPasswordDto): Promise<void> {
    await api.post('/auth/forgot-password', data);
  },

  async resetPassword(data: ResetPasswordDto): Promise<void> {
    await api.post('/auth/reset-password', data);
  },

  async verifyEmail(token: string): Promise<void> {
    await api.post('/auth/verify-email', { token });
  },

  async resendVerificationEmail(): Promise<void> {
    await api.post('/auth/verify-email/resend', {});
  },

  async setupTwoFactor(): Promise<TwoFactorSetupResponse> {
    return api.post('/auth/2fa/setup', {});
  },

  async verifyTwoFactor(data: VerifyTwoFactorDto): Promise<void> {
    await api.post('/auth/2fa/verify', data);
  },

  /** code: from the authenticator app, or a backup code. */
  async disableTwoFactor(code: string): Promise<void> {
    await api.post('/auth/2fa/disable', { code });
  },

  async regenerateBackupCodes(code: string): Promise<{ backupCodes: string[] }> {
    return api.post('/auth/2fa/backup-codes/regenerate', { code });
  },

  /** Second step of a sign-in with Google or a code. */
  async completeOAuthTwoFactor(code: string): Promise<LoginResponse> {
    return api.post('/auth/oauth/2fa', { code });
  },

  /** Everything stored about the signed-in person. */
  async exportData(): Promise<object> {
    return api.get('/compliance/data-export');
  },

  /** Closes the account for good. Which proof is needed depends on how the account signs in. */
  async deleteAccount(proof: { password?: string; code?: string }): Promise<void> {
    await api.post('/compliance/delete-account', proof);
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await api.post('/users/me/change-password', { currentPassword, newPassword });
  },
};
