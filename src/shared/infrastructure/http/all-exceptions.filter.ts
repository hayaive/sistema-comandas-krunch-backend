import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { type ApiResponse, requestPath } from './api-response';
import { toHttpError } from './http-error';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const { status, message, details } = toHttpError(exception);
    if (status >= 500) {
      this.logger.error(
        exception instanceof Error
          ? (exception.stack ?? exception.message)
          : String(exception),
      );
    }
    const body: ApiResponse<{ message: string; details?: unknown }> = {
      status,
      path: requestPath(req),
      data: details === undefined ? { message } : { message, details },
      metadata: null,
    };
    res.status(status).json(body);
  }
}
