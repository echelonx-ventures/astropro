import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { randomUUID } from 'crypto';

declare module 'express' {
  interface Request {
    id?: string;
  }
}

/**
 * Attaches a request id and logs method, path, status and duration
 * for every request.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    if (!request.id) {
      request.id = (request.headers['x-request-id'] as string) || randomUUID();
      response.setHeader('X-Request-ID', request.id);
    }

    const started = Date.now();
    const { method, originalUrl } = request;

    return next.handle().pipe(
      tap({
        next: () => {
          this.logger.log(
            `${method} ${originalUrl} ${response.statusCode} ${Date.now() - started}ms`,
          );
        },
        error: (error: unknown) => {
          // The exception filter sets the status on the response only after this.
          const status = error instanceof HttpException ? error.getStatus() : 500;
          this.logger.warn(
            `${method} ${originalUrl} ${status} ${Date.now() - started}ms`,
          );
        },
      }),
    );
  }
}