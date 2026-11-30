import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { AppError } from './errors';
import { RequestContext } from './request-context';
import { AuthService } from '../modules/users/auth.service';

const PUBLIC = 'isPublic';
export const Public = () => SetMetadata(PUBLIC, true);

export type AuthedRequest = FastifyRequest & { ctx?: RequestContext };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new AppError('UNAUTHENTICATED', 'Missing bearer token');
    req.ctx = this.auth.verify(header.slice('Bearer '.length));
    return true;
  }
}
