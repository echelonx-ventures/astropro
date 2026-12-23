import { ExecutionContext, Logger, UnauthorizedException } from '@nestjs/common';
import { lastValueFrom, throwError } from 'rxjs';
import { LoggingInterceptor } from './logging.interceptor';

describe('LoggingInterceptor', () => {
  it.each([
    [new UnauthorizedException(), 401],
    [new Error('boom'), 500],
  ])('logs the status the client gets for %s', async (error, status) => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const context = {
      switchToHttp: () => ({
        getRequest: () => ({ headers: {}, method: 'POST', originalUrl: '/x' }),
        getResponse: () => ({ statusCode: 201, setHeader: jest.fn() }),
      }),
    } as unknown as ExecutionContext;

    const result = new LoggingInterceptor().intercept(context, { handle: () => throwError(() => error) });

    await expect(lastValueFrom(result)).rejects.toBe(error);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`POST /x ${status} `));
  });
});
