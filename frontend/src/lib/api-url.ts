/**
 * Where the API is. In production a path, "/api/v1": every tenant's website
 * talks to the API at its own address, which is how the server knows the tenant.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/** For live messages, on the same host as the API. Empty: the address of the page. */
export const LIVE_URL = API_URL.startsWith('/') ? '' : new URL(API_URL).origin;
