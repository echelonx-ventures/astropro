import type { NodeOptions } from '@sentry/nextjs';

const PRIVATE_HEADERS = { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] };

/**
 * Sentry 11 collects all of this unless told not to. Bodies, cookies, addresses
 * and query values can hold personal data, so they are not sent.
 */
export const DATA_COLLECTION: NodeOptions['dataCollection'] = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: PRIVATE_HEADERS, response: PRIVATE_HEADERS },
  httpBodies: [],
  urlQueryParams: false,
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  stackFrameVariables: false,
};
