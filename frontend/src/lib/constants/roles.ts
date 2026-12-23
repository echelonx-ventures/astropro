export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  CONSULTANT: 'CONSULTANT',
  USER: 'USER',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

/** Where each kind of user lands after signing in. */
export function homePathForRole(role?: string | null): string {
  switch (role) {
    case ROLES.SUPER_ADMIN:
    case ROLES.ADMIN:
      return '/admin';
    case ROLES.CONSULTANT:
      return '/consultant/dashboard';
    default:
      return '/user';
  }
}

/**
 * Accepts a post-login `callbackUrl` only when it is a same-site path, so a
 * crafted link cannot bounce a freshly signed-in user to another site.
 */
export function safeCallbackUrl(value?: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null;
  if (value === '/login' || value.startsWith('/login?') || value === '/register') return null;
  return value;
}
