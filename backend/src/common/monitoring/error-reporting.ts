import { ConsoleLogger } from '@nestjs/common';
import * as Sentry from '@sentry/node';

/**
 * Sentry 11 collects all of this unless told not to. Bodies, cookies, addresses
 * and query values can hold personal data, so they stay here.
 */
const PRIVATE_HEADERS = { deny: ['forwarded', '-ip', 'remote-', 'via', '-user'] };
export const DATA_COLLECTION: Sentry.NodeOptions['dataCollection'] = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: PRIVATE_HEADERS, response: PRIVATE_HEADERS },
  httpBodies: [],
  urlQueryParams: false,
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  stackFrameVariables: false,
};

/** Starts Sentry once SENTRY_DSN is known. Without it errors are only logged. */
export function initErrorReporting(): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn || Sentry.isInitialized()) return;
  Sentry.init({
    dsn,
    dataCollection: DATA_COLLECTION,
    environment: process.env.NODE_ENV || 'development',
    release: process.env.APP_VERSION || undefined,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE || 0.1),
  });
}

/**
 * Sends everything logged as an error to Sentry too. Requests, queue jobs,
 * scheduled tasks and Nest itself all log their failures, so this one place
 * covers the API and the worker.
 */
export class ReportingLogger extends ConsoleLogger {
  error(message: any, ...params: any[]): void {
    super.error(message, ...params);
    if (!Sentry.isInitialized()) return;

    // Nest appends the logger's name; a stack may come before it.
    const context = params.length ? params[params.length - 1] : this.context;
    const stack = params.find((param) => typeof param === 'string' && /\n\s+at /.test(param));
    let error = message;
    if (!(message instanceof Error)) {
      error = new Error(typeof message === 'string' ? message : JSON.stringify(message));
      if (stack) error.stack = stack;
    }
    Sentry.captureException(error, { tags: { logger: typeof context === 'string' && context !== stack ? context : 'unknown' } });
  }
}
