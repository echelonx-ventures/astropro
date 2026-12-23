import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { ReportingLogger } from './error-reporting';

jest.mock('@sentry/node', () => ({ init: jest.fn(), isInitialized: jest.fn(), captureException: jest.fn() }));

describe('ReportingLogger', () => {
  const capture = Sentry.captureException as jest.Mock;
  const isInitialized = Sentry.isInitialized as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(process.stdout, 'write').mockReturnValue(true);
    jest.spyOn(process.stderr, 'write').mockReturnValue(true);
    Logger.overrideLogger(new ReportingLogger(''));
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => Logger.overrideLogger(['error', 'warn', 'log']));

  it('sends errors of every logger with its name and the original stack', () => {
    isInitialized.mockReturnValue(true);
    const cause = new Error('database is gone');
    new Logger('Payments').error(`Failed: ${cause.message}`, cause.stack);
    const [error, { tags }] = capture.mock.calls[0];
    expect(error.message).toBe('Failed: database is gone');
    expect(error.stack).toBe(cause.stack);
    expect(tags).toEqual({ logger: 'Payments' });
  });

  it('sends no warnings, and nothing at all without Sentry', () => {
    isInitialized.mockReturnValue(true);
    new Logger('Payments').warn('odd');
    isInitialized.mockReturnValue(false);
    new Logger('Payments').error('bad');
    expect(capture).not.toHaveBeenCalled();
  });
});
