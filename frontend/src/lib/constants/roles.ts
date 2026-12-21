export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  CONSULTANT: 'CONSULTANT',
  USER: 'USER',
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

/**
 * Where each kind of user lands after signing in.
 * The admin dashboard is SUPER_ADMIN-only on the API, so ADMIN users start
 * on the regular user home.
 */
export function homePathForRole(role?: string | null): string {
  switch (role) {
    case ROLES.SUPER_ADMIN:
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

export const PERMISSIONS = {
  // User
  'users:view_all': 'View all users',
  'users:update_any': 'Update any user',
  'users:suspend': 'Suspend users',
  'users:delete': 'Delete users',

  // Consultant
  'consultants:apply': 'Apply as consultant',
  'consultants:verify': 'Verify consultants',
  'consultants:reject': 'Reject consultants',
  'consultants:update_own': 'Update own consultant profile',

  // Appointments
  'appointments:view_all': 'View all appointments',
  'appointments:view_own': 'View own appointments',
  'appointments:book': 'Book appointments',
  'appointments:cancel_own': 'Cancel own appointments',
  'appointments:cancel_any': 'Cancel any appointment',
  'appointments:reschedule': 'Reschedule appointments',
  'appointments:manage_availability': 'Manage availability',

  // Payments
  'payments:view_all': 'View all payments',
  'payments:view_own': 'View own payments',
  'payments:view_earnings': 'View consultant earnings',
  'payments:refund': 'Process refunds',

  // Documents
  'documents:upload': 'Upload documents',
  'documents:view_own': 'View own documents',
  'documents:share': 'Share documents',
  'documents:delete_own': 'Delete own documents',

  // AI
  'ai:use': 'Use AI chat',
  'ai:manage_templates': 'Manage prompt templates',

  // Reviews
  'reviews:submit': 'Submit reviews',
  'reviews:moderate': 'Moderate reviews',

  // Analytics
  'analytics:platform': 'View platform analytics',
  'analytics:consultant': 'View consultant analytics',
  'analytics:export': 'Export reports',

  // Notifications
  'notifications:send_system': 'Send system notifications',

  // Compliance
  'compliance:audit_logs': 'View audit logs',
  'compliance:data_export': 'Request data export',
  'compliance:account_deletion': 'Request account deletion',

  // Admin
  'admin:platform_settings': 'Manage platform settings',
  'admin:kyc': 'Manage KYC records',
} as const;

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  SUPER_ADMIN: Object.keys(PERMISSIONS),
  CONSULTANT: [
    'consultants:apply',
    'consultants:update_own',
    'appointments:view_own',
    'appointments:cancel_own',
    'appointments:reschedule',
    'appointments:manage_availability',
    'payments:view_own',
    'payments:view_earnings',
    'documents:upload',
    'documents:view_own',
    'documents:share',
    'documents:delete_own',
    'ai:use',
    'reviews:submit',
    'analytics:consultant',
    'analytics:export',
    'compliance:data_export',
    'compliance:account_deletion',
  ],
  USER: [
    'appointments:view_own',
    'appointments:book',
    'appointments:cancel_own',
    'appointments:reschedule',
    'payments:view_own',
    'documents:upload',
    'documents:view_own',
    'documents:share',
    'documents:delete_own',
    'ai:use',
    'reviews:submit',
    'compliance:data_export',
    'compliance:account_deletion',
  ],
};
