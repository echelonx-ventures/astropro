import { CallHandler, ExecutionContext, Injectable, NestInterceptor, StreamableFile } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/**
 * Wraps successful responses in a consistent `{ data: ... }` envelope.
 * Files, and bodies that already are `{ data: ... }`, pass through untouched.
 */
@Injectable()
export class TransformInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    return next.handle().pipe(
      map((body) => {
        if (
          body instanceof StreamableFile ||
          (body !== null && typeof body === 'object' && 'data' in (body as Record<string, unknown>))
        ) {
          return body;
        }
        return { data: body };
      }),
    );
  }
}