import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AppError } from './errors';
import { AuthedRequest } from './auth.guard';
import { RequestContext } from './request-context';

/** The verified caller (tenant, user, role). Only ever comes from the token. */
export const Ctx = createParamDecorator((_data: unknown, context: ExecutionContext): RequestContext => {
  const ctx = context.switchToHttp().getRequest<AuthedRequest>().ctx;
  if (!ctx) throw new AppError('UNAUTHENTICATED', 'Missing bearer token');
  return ctx;
});
