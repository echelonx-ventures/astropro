import { API_URL } from '@/lib/api-url';
import { tenantHeader } from '@/lib/managed-tenant';

/** Tells the page that the API refused something until new terms are accepted; see ConsentDialog. */
export const CONSENT_NEEDED = 'consent-needed';

/**
 * Performs a single fetch against the API with httpOnly cookies.
 * Throws an Error carrying `status` when the response is not ok.
 */
async function send<T>(
  endpoint: string,
  options: RequestInit = {},
  asFile = false,
): Promise<T> {
  const headers: HeadersInit = {
    // The browser sets the type of a form itself, boundary included.
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...options.headers,
  };

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (response.ok && asFile) return (await response.blob()) as T;

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON responses (e.g. proxy errors) are handled below.
  }

  if (!response.ok) {
    const message =
      (data as { message?: string } | null)?.message ||
      `Request failed with status ${response.status}`;
    const error = new Error(message) as Error & {
      status: number;
      data?: unknown;
    };
    error.status = response.status;
    error.data = data;
    if (response.status === 403 && message === 'Please accept the new terms first') window.dispatchEvent(new Event(CONSENT_NEEDED));
    throw error;
  }

  return (data as { data: T }).data;
}

/**
 * Asks the backend to rotate the token pair using the httpOnly
 * refresh_token cookie. Resolves true when the refresh succeeded.
 */
async function refreshTokens(): Promise<boolean> {
  try {
    const response = await fetch(`${API_URL}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Sends an unauthenticated visitor to the login page, preserving the page
 * they were on. Never runs during SSR.
 */
function redirectToLogin(): void {
  if (typeof window === 'undefined') return;
  const callbackUrl = encodeURIComponent(window.location.pathname);
  // reauth: the session is dead even if a stale cookie is still present, so
  // the middleware must show the login page rather than redirect away.
  window.location.href = `/login?callbackUrl=${callbackUrl}&reauth=1`;
}

/**
 * API request helper with automatic session recovery:
 *
 * - A 401 triggers exactly one token refresh (using the httpOnly
 *   refresh_token cookie) and a single retry of the original request.
 * - If the refresh fails, or the retry also returns 401, the user is
 *   redirected to /login with a callbackUrl.
 * - Non-401 errors propagate unchanged.
 */
/**
 * Endpoints where a 401 means "wrong credentials / code", not "session
 * expired": the error must reach the form instead of triggering a refresh
 * and a redirect that reloads the page and hides the message.
 */
const CREDENTIAL_ENDPOINTS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/oauth/2fa',
  '/auth/code',
  '/auth/code/verify',
  '/auth/code/register',
];

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  asFile = false,
): Promise<T> {
  // Fixed here, so that a second try goes to the same tenant.
  options = { ...options, headers: { ...options.headers, ...tenantHeader(endpoint) } };
  try {
    return await send<T>(endpoint, options, asFile);
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status !== 401) throw error;
    if (CREDENTIAL_ENDPOINTS.some((p) => endpoint === p || endpoint.startsWith(`${p}?`))) throw error;

    const refreshed = await refreshTokens();
    if (!refreshed) {
      redirectToLogin();
      throw error;
    }

    try {
      return await send<T>(endpoint, options, asFile);
    } catch (retryError) {
      if ((retryError as { status?: number }).status === 401) {
        redirectToLogin();
      }
      throw retryError;
    }
  }
}

export const api = {
  get: <T>(endpoint: string) => request<T>(endpoint, { method: 'GET' }),
  post: <T>(endpoint: string, body: unknown) =>
    request<T>(endpoint, { method: 'POST', body: JSON.stringify(body) }),
  patch: <T>(endpoint: string, body: unknown) =>
    request<T>(endpoint, { method: 'PATCH', body: JSON.stringify(body) }),
  put: <T>(endpoint: string, body: unknown) =>
    request<T>(endpoint, { method: 'PUT', body: JSON.stringify(body) }),
  delete: <T>(endpoint: string) =>
    request<T>(endpoint, { method: 'DELETE' }),
  upload: <T>(endpoint: string, form: FormData) => request<T>(endpoint, { method: 'POST', body: form }),
  file: (endpoint: string) => request<Blob>(endpoint, { method: 'GET' }, true),
};