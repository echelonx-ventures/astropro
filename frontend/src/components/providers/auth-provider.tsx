'use client';

import { API_URL } from '@/lib/api-url';
import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';

interface ConsultantProfile {
  id: string;
  domain: string;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  rejectionReason: string | null;
  isAvailable: boolean;
  ratingAvg: number;
  ratingCount: number;
  totalConsultations: number;
  consultationFee: number;
  currency: string;
}

interface User {
  id: string;
  email: string;
  emailVerified: boolean;
  firstName: string;
  lastName: string;
  role: 'SUPER_ADMIN' | 'ADMIN' | 'CONSULTANT' | 'USER';
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  avatarUrl: string | null;
  timezone: string;
  /** null: not chosen yet. */
  locale: string | null;
  currency: string;
  country: string | null;
  twoFactorEnabled: boolean;
  hasPassword: boolean;
  managesTenants: boolean;
  /** Can be used to sign in. */
  signInPhone: string | null;
  /** What they still have to accept. */
  pendingConsents?: Array<{ page: 'terms' | 'privacy'; version: string }>;
  consultant?: ConsultantProfile;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

interface RegisterData {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone?: string;
  timezone?: string;
  locale?: string;
  country?: string;
  consentTerms: boolean;
  consentPrivacy: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const queryClient = useQueryClient();

  const fetchUser = useCallback(async () => {
    try {
      const getMe = () =>
        fetch(`${API_URL}/users/me`, {
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
          },
        });

      let response = await getMe();

      // The access token lives 15 minutes; the refresh cookie keeps the
      // session for 30 days. Renew once before treating the user as signed out.
      if (response.status === 401) {
        const refreshed = await fetch(`${API_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });
        if (refreshed.ok) response = await getMe();
      }

      if (response.ok) {
        const data = await response.json();
        setUser(data.data);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  const login = async (email: string, password: string) => {
    const response = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email, password }),
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || 'Login failed');
    }

    if (data.data.requiresTwoFactor) {
      throw new Error('2FA_REQUIRED');
    }

    await fetchUser();
  };

  const register = async (data: RegisterData) => {
    const response = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.message || 'Registration failed');
    }

    await fetchUser();
  };

  const logout = async () => {
    try {
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allDevices: false }),
      });
    } finally {
      setUser(null);
      // The next person to sign in here must not see this one's data.
      queryClient.clear();
      router.push('/login');
    }
  };

  const refreshUser = async () => {
    await fetchUser();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
