import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { RequestWithCorrelationId } from '../middleware/correlation-id.middleware';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest<RequestWithCorrelationId>();
    const res = context.switchToHttp().getResponse();
    const startTime = Date.now();

    const correlationId = req.correlationId ?? 'unknown';
    const method = req.method;
    const url = req.originalUrl ?? req.url;
    const userSub = (req as any).user?.sub ?? 'anonymous';

    return next.handle().pipe(
      tap(() => {
        const durationMs = Date.now() - startTime;
        const statusCode = res.statusCode;

        const logPayload = JSON.stringify({
          correlationId,
          timestamp: new Date().toISOString(),
          method,
          url,
          statusCode,
          durationMs,
          userSub,
        });

        this.logger.log(logPayload);
      }),
    );
  }
}
