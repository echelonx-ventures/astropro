'use client';

import { API_URL } from '@/lib/api-url';
import { useState, useEffect } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { TimezoneSelect } from '@/components/consultant/weekly-hours';
import { CountrySelect } from '@/components/country-select';
import { currencyName } from '@/lib/currencies';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import Link from 'next/link';
import { authApi } from '@/lib/api';
import { passwordProblem } from '@/lib/password';
import { SignInPhone } from '@/components/sign-in-phone';
import { DeleteAccount } from '@/components/delete-account';
import { ExportData } from '@/components/export-data';
import { BackupCodes } from '@/components/backup-codes';
import type { User } from '@/lib/api/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { AvatarPicker } from '@/components/avatar-picker';
import { toast } from '@/components/ui/use-toast';
import { Loader2, User as UserIcon, Shield, Key, Bell, Trash2, Save, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { useT } from '@/lib/i18n/use-t';

const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

interface FormErrors {
  firstName?: string;
  lastName?: string;
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
}

export default function SettingsPage() {
  const t = useT();
  const { user, isLoading: authLoading, refreshUser } = useAuth();
  const site = useSiteSettings();
  const googleSignIn = site?.signIn.google;
  const [activeTab, setActiveTab] = useState<'profile' | 'security' | 'notifications' | 'danger'>('profile');
  const [isSaving, setIsSaving] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});

  // Profile form state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [timezone, setTimezone] = useState('');
  const [currency, setCurrency] = useState('');
  const [country, setCountry] = useState('');

  // Security form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [twoFactorAction, setTwoFactorAction] = useState<'disable' | 'codes' | null>(null);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);

  // Back from connecting Google.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get('error');
    if (!error && !params.has('linked')) return;
    setActiveTab('security');
    if (error) {
      const description =
        error === 'oauth_in_use'
          ? t('That Google account is already connected to another user')
          : t('Google was not connected. Please try again.');
      toast({ title: t('Error'), description, variant: 'destructive' });
    } else {
      toast({ title: t('Success'), description: t('Google is connected. You can now sign in with it.') });
    }
    window.history.replaceState(null, '', '/settings');
  }, []);

  useEffect(() => {
    if (user) {
      setFirstName(user.firstName);
      setLastName(user.lastName);
      setTimezone(user.timezone);
      setCurrency(user.currency);
      setCountry(user.country ?? '');
    }
  }, [user]);

  const validateProfile = () => {
    const newErrors: FormErrors = {};
    if (!firstName.trim()) newErrors.firstName = t('First name is required');
    if (!lastName.trim()) newErrors.lastName = t('Last name is required');
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateSecurity = () => {
    const newErrors: FormErrors = {};
    if (!currentPassword) newErrors.currentPassword = t('Current password is required');
    const problem = newPassword && passwordProblem(newPassword);
    if (problem) newErrors.newPassword = problem;
    if (newPassword !== confirmPassword) newErrors.confirmPassword = t('Passwords do not match');
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleProfileSave = async () => {
    if (!validateProfile()) return;
    try {
      setIsSaving(true);
      await authApi.updateProfile({ firstName, lastName, timezone, currency, country: country || undefined });
      await refreshUser();
      toast({ title: t('Success'), description: t('Profile updated successfully') });
    } catch (error) {
      toast({
        title: t('Error'),
        description: t.message(error instanceof Error ? error.message : 'Failed to update profile'),
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSecuritySave = async () => {
    if (!validateSecurity()) return;
    if (!newPassword) {
      toast({ title: t('Error'), description: t('Enter a new password to change it'), variant: 'destructive' });
      return;
    }
    try {
      setIsSaving(true);
      await authApi.changePassword(currentPassword, newPassword);
      toast({ title: t('Success'), description: t('Password changed. Your other devices were signed out.') });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error) {
      toast({
        title: t('Error'),
        description: t.message(error instanceof Error ? error.message : 'Failed to change password'),
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTwoFactorAction = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSaving(true);
      if (twoFactorAction === 'disable') {
        await authApi.disableTwoFactor(twoFactorCode);
        await refreshUser();
        setBackupCodes(null);
        toast({ title: t('Success'), description: t('Two-factor authentication is off') });
      } else {
        const result = await authApi.regenerateBackupCodes(twoFactorCode);
        setBackupCodes(result.backupCodes);
      }
      setTwoFactorAction(null);
      setTwoFactorCode('');
    } catch (error) {
      toast({
        title: t('Error'),
        description: t.message(error instanceof Error ? error.message : 'Something went wrong'),
        variant: 'destructive',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (authLoading) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!user) {
    return null;
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />

      <main className="mx-auto max-w-4xl flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <div className="mb-8">
            <h1 className="text-3xl font-bold">{t('Settings')}</h1>
            <p className="text-muted-foreground mt-2">{t('Manage your account preferences and security')}</p>
          </div>

          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as 'profile' | 'security' | 'notifications' | 'danger')} className="w-full">
            <TabsList className="grid h-auto w-full grid-cols-2 sm:grid-cols-4">
              <TabsTrigger value="profile"><UserIcon className="mr-2 h-4 w-4" />{t('Profile')}</TabsTrigger>
              <TabsTrigger value="security"><Shield className="mr-2 h-4 w-4" />{t('Security')}</TabsTrigger>
              <TabsTrigger value="notifications"><Bell className="mr-2 h-4 w-4" />{t('Notifications')}</TabsTrigger>
              <TabsTrigger value="danger"><Trash2 className="mr-2 h-4 w-4" />{t('Danger Zone')}</TabsTrigger>
            </TabsList>

            <TabsContent value="profile" className="mt-6 space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>{t('Profile Information')}</CardTitle>
                  <CardDescription>{t('Update your personal information')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <AvatarPicker />
                  <Separator />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="firstName">{t('First Name')}</Label>
                      <Input
                        id="firstName"
                        value={firstName}
                        onChange={(e) => { setFirstName(e.target.value); if (errors.firstName) setErrors({...errors, firstName: undefined}); }}
                        className={errors.firstName ? 'border-destructive focus:ring-destructive' : ''}
                      />
                      {errors.firstName && <p className="text-sm text-destructive">{errors.firstName}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lastName">{t('Last Name')}</Label>
                      <Input
                        id="lastName"
                        value={lastName}
                        onChange={(e) => { setLastName(e.target.value); if (errors.lastName) setErrors({...errors, lastName: undefined}); }}
                        className={errors.lastName ? 'border-destructive focus:ring-destructive' : ''}
                      />
                      {errors.lastName && <p className="text-sm text-destructive">{errors.lastName}</p>}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">{t('Email')}</Label>
                    <Input id="email" type="email" value={user.email} disabled />
                    <p className="text-xs text-muted-foreground">{t('Email cannot be changed')}</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="country">{t('Country')}</Label>
                      <CountrySelect id="country" autoComplete="country" className={SELECT} served={site?.countries ?? []} value={country} onChange={(e) => setCountry(e.target.value)} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="timezone">{t('Timezone')}</Label>
                      <TimezoneSelect id="timezone" value={timezone} onChange={setTimezone} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="currency">{t('Currency')}</Label>
                      <select id="currency" className={SELECT} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                        {site?.currencies.map(({ code }) => (
                          <option key={code} value={code}>
                            {currencyName(code, t.language)}
                          </option>
                        ))}
                      </select>
                      <p className="text-xs text-muted-foreground">{t('Used to filter prices. You pay in the currency of the consultant.')}</p>
                    </div>
                  </div>
                  <div className="flex justify-end pt-4 border-t">
                    <Button onClick={handleProfileSave} disabled={isSaving}>
                      <Save className="h-4 w-4 mr-2" />
                      {isSaving ? t('Saving...') : t('Save Changes')}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="security" className="mt-6 space-y-6">
              {site?.signIn.password !== false && (
                <Card>
                  <CardHeader>
                    <CardTitle>{t('Change Password')}</CardTitle>
                    <CardDescription>{t('Update your password for security')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="space-y-2">
                      <Label htmlFor="currentPassword">{t('Current Password')}</Label>
                      <div className="relative">
                        <Input
                          id="currentPassword"
                          type={showCurrentPassword ? 'text' : 'password'}
                          value={currentPassword}
                          onChange={(e) => { setCurrentPassword(e.target.value); if (errors.currentPassword) setErrors({...errors, currentPassword: undefined}); }}
                          className={errors.currentPassword ? 'border-destructive focus:ring-destructive' : ''}
                        />
                        <button type="button" aria-label={showCurrentPassword ? t('Hide the current password') : t('Show the current password')} onClick={() => setShowCurrentPassword(!showCurrentPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                          {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {errors.currentPassword && <p className="text-sm text-destructive">{errors.currentPassword}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="newPassword">{t('New Password')}</Label>
                      <div className="relative">
                        <Input
                          id="newPassword"
                          type={showNewPassword ? 'text' : 'password'}
                          value={newPassword}
                          onChange={(e) => { setNewPassword(e.target.value); if (errors.newPassword) setErrors({...errors, newPassword: undefined}); }}
                          className={errors.newPassword ? 'border-destructive focus:ring-destructive' : ''}
                        />
                        <button type="button" aria-label={showNewPassword ? t('Hide the new password') : t('Show the new password')} onClick={() => setShowNewPassword(!showNewPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                          {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {errors.newPassword && <p className="text-sm text-destructive">{errors.newPassword}</p>}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="confirmPassword">{t('Confirm New Password')}</Label>
                      <div className="relative">
                        <Input
                          id="confirmPassword"
                          type={showConfirmPassword ? 'text' : 'password'}
                          value={confirmPassword}
                          onChange={(e) => { setConfirmPassword(e.target.value); if (errors.confirmPassword) setErrors({...errors, confirmPassword: undefined}); }}
                          className={errors.confirmPassword ? 'border-destructive focus:ring-destructive' : ''}
                        />
                        <button type="button" aria-label={showConfirmPassword ? t('Hide the repeated password') : t('Show the repeated password')} onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                          {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                      {errors.confirmPassword && <p className="text-sm text-destructive">{errors.confirmPassword}</p>}
                    </div>
                    <div className="flex justify-end pt-4 border-t">
                      <Button onClick={handleSecuritySave} disabled={isSaving || !newPassword}>
                        <Key className="h-4 w-4 mr-2" />
                        {isSaving ? t('Saving...') : t('Change Password')}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              <SignInPhone />

              <Card>
                <CardHeader>
                  <CardTitle>{t('Two-Factor Authentication')}</CardTitle>
                  <CardDescription>{t('Add an extra layer of security to your account')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">{t('Authenticator App')}</p>
                      <p className="text-sm text-muted-foreground">{t('Use Google Authenticator, Authy, or similar')}</p>
                    </div>
                    {user.twoFactorEnabled ? (
                      <Button variant="outline" onClick={() => setTwoFactorAction('disable')}>{t('Disable')}</Button>
                    ) : (
                      <Button asChild><Link href="/2fa-setup">{t('Enable')}</Link></Button>
                    )}
                  </div>
                  {user.twoFactorEnabled && (
                    <div className="pt-4 border-t space-y-4">
                      <div className="flex items-center justify-between">
                        <p className="text-sm text-muted-foreground">{t('2FA is enabled')}</p>
                        <Button variant="outline" size="sm" onClick={() => setTwoFactorAction('codes')}>{t('New Backup Codes')}</Button>
                      </div>
                      {twoFactorAction && (
                        <form onSubmit={handleTwoFactorAction} className="space-y-2">
                          <Label htmlFor="twoFactorCode">
                            {twoFactorAction === 'disable'
                              ? t('To turn two-factor off, enter a code from your app or a backup code')
                              : t('To replace your backup codes, enter a code from your app')}
                          </Label>
                          <div className="flex gap-2">
                            <Input
                              id="twoFactorCode"
                              value={twoFactorCode}
                              onChange={(e) => setTwoFactorCode(e.target.value)}
                              autoComplete="one-time-code"
                              maxLength={16}
                              autoFocus
                            />
                            <Button type="submit" disabled={isSaving || twoFactorCode.trim().length < 6}>{t('Confirm')}</Button>
                          </div>
                        </form>
                      )}
                      {backupCodes && <BackupCodes codes={backupCodes} />}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Connected Accounts */}
              <Card>
                <CardHeader>
                  <CardTitle>{t('Connected Accounts')}</CardTitle>
                  <CardDescription>{t('Link external accounts for easier sign-in')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-primary/10 rounded-lg">
                        <svg className="h-4 w-4 text-primary" viewBox="0 0 24 24">
                          <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                          <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                          <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                          <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                        </svg>
                      </div>
                      <div>
                        <p className="font-medium">{t('Google')}</p>
                        <p className="text-sm text-muted-foreground">{t('Sign in with your Google account')}</p>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      disabled={!googleSignIn}
                      onClick={() => window.location.href = `${API_URL}/auth/oauth/google?link=1`}
                    >
                      {t('Connect')}
                    </Button>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {t('More providers coming soon (Apple, Microsoft, GitHub)')}
                  </p>
                </CardContent>
              </Card>

              <Card className="border-destructive">
                <CardHeader>
                  <CardTitle className="text-destructive">{t('Active Sessions')}</CardTitle>
                  <CardDescription>{t('Manage your active login sessions')}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg"><Key className="h-4 w-4 text-primary" /></div>
                        <div>
                          <p className="font-medium">{t('Current Session')}</p>
                          <p className="text-sm text-muted-foreground">{t('This device • Active now')}</p>
                        </div>
                      </div>
                      <Badge variant="success">{t('Current')}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground text-center">
                      {t('Session management coming soon')}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="notifications" className="mt-6 space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>{t('Notification Preferences')}</CardTitle>
                  <CardDescription>{t('Choose how you want to be notified')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-4">
                    {[
                      { title: t('Appointment Reminders'), desc: t('Get reminded before your appointments'), channels: ['email', 'push'] },
                      { title: t('Booking Confirmations'), desc: t('Confirmations when appointments are booked'), channels: ['email', 'push'] },
                      { title: t('Payment Receipts'), desc: t('Receipts for successful payments'), channels: ['email'] },
                      { title: t('New Messages'), desc: t('Notifications for new chat messages'), channels: ['email', 'push', 'sms'] },
                      { title: t('Marketing Updates'), desc: t('Product updates and promotions'), channels: ['email'] },
                    ].map((item) => (
                      <div key={item.title} className="flex items-center justify-between p-4 bg-muted/50 rounded-lg">
                        <div>
                          <p className="font-medium">{item.title}</p>
                          <p className="text-sm text-muted-foreground">{item.desc}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {item.channels.map((channel) => (
                            <Badge key={channel} variant="secondary" className="text-xs capitalize">{channel}</Badge>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {t('Notification preference management coming soon')}
                  </p>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="danger" className="mt-6 space-y-6">
              <ExportData />
              <DeleteAccount />
            </TabsContent>
          </Tabs>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}