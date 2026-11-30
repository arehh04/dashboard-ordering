import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { AppError, ErrorCode } from './errors';

const BY_HTTP_STATUS: Record<number, ErrorCode> = { 400: 'VALIDATION_ERROR', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 429: 'RATE_LIMITED' };

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<FastifyReply>();

    if (exception instanceof AppError) {
      return reply.status(exception.httpStatus).send({ error: { code: exception.code, message: exception.message, details: exception.details } });
    }
    if (exception instanceof HttpException && exception.getStatus() < 500) {
      const status = exception.getStatus();
      const code = BY_HTTP_STATUS[status] ?? 'VALIDATION_ERROR';
      return reply.status(status).send({ error: { code, message: exception.message } });
    }
    // Fastify's own client errors (malformed JSON, rate limit, payload too large) carry a 4xx statusCode.
    const status = (exception as { statusCode?: unknown } | null)?.statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      const code = BY_HTTP_STATUS[status] ?? 'VALIDATION_ERROR';
      const message = status === 429 ? 'Too many requests. Try again later.' : status === 400 ? 'Malformed request' : 'Request rejected';
      return reply.status(status).send({ error: { code, message } });
    }
    // Unexpected: log the detail, never leak it.
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Something went wrong' } });
  }
}
