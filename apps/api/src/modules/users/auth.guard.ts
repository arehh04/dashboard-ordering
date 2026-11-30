import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/errors';
import { AuthedRequest } from '../../common/request-context';
import { AuthService } from './auth.service';

const PUBLIC = 'isPublic';
export const Public = () => SetMetadata(PUBLIC, true);

/** Lives in `users` (it needs AuthService), so `common` stays free of module imports. */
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
