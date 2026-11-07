import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export type ErrorResponseBody = {
  statusCode: number;
  message: string | string[];
  error: string;
  timestamp: string;
  path: string;
  correlationId: string;
};

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { correlationId?: string }>();
    const correlationId = request.correlationId ?? (request.headers['x-correlation-id'] as string) ?? 'unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | string[] = 'Internal server error';
    let errorName = 'Internal Server Error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === 'string') {
        message = res;
        errorName = exception.name;
      } else if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, unknown>;
        message = (resObj.message as string | string[]) ?? exception.message;
        errorName = (resObj.error as string) ?? exception.name;
      }
    } else if (exception && typeof exception === 'object') {
      const err = exception as Record<string, unknown>;
      
      // Handle Prisma errors cleanly
      if (err.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        const meta = err.meta as { target?: string[] | string } | undefined;
        const target = Array.isArray(meta?.target) ? meta.target.join(', ') : (meta?.target || 'field');
        message = `Unique constraint violation on ${target}`;
        errorName = 'Conflict';
      } else if (err.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        message = 'Record to update/delete not found';
        errorName = 'Not Found';
      } else {
        const isProd = process.env.NODE_ENV === 'production';
        this.logger.error(`[${correlationId}] Unhandled Exception on ${request.method} ${request.url}:`, exception);
        message = isProd ? 'An unexpected internal error occurred' : String(err.message ?? 'Unknown server error');
      }
    }

    const errorResponseBody: ErrorResponseBody = {
      statusCode: status,
      message,
      error: errorName,
      timestamp: new Date().toISOString(),
      path: request.url,
      correlationId,
    };

    response.status(status).json(errorResponseBody);
  }
}
