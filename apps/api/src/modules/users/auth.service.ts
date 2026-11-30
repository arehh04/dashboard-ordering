import { JwtService } from '@nestjs/jwt';
import { hash, verify as verifyHash } from '@node-rs/argon2';
import type { LoginResponse } from '@dashboard/contracts';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/errors';
import { RequestContext, Role } from '../../common/request-context';
import { UserRepository } from './user.repository';

export interface LoginThrottle {
  maxFailures: number;
  windowMs: number;
}

const ROLES: readonly Role[] = ['manager', 'viewer'];
const BAD_CREDENTIALS = 'Invalid email or password';

export class AuthService {
  /** Per-instance failure counter. In a multi-instance deployment this moves to Redis (DESIGN.md 14). */
  private failures = new Map<string, { count: number; since: number }>();
  private dummyHash?: Promise<string>;

  constructor(
    private readonly users: UserRepository,
    private readonly jwt: JwtService,
    private readonly clock: Clock,
    private readonly throttle: LoginThrottle,
  ) {}

  async login(email: string, password: string): Promise<LoginResponse> {
    this.assertNotLocked(email);

    const user = await this.users.findByEmail(email);
    // Always do one hash verification so timing does not reveal whether the email exists.
    const hashToCheck = user?.passwordHash ?? (await this.getDummyHash());
    const ok = await verifyHash(hashToCheck, password).catch(() => false);

    if (!user || !ok) {
      this.recordFailure(email);
      throw new AppError('UNAUTHENTICATED', BAD_CREDENTIALS);
    }

    this.failures.delete(email);
    const accessToken = await this.jwt.signAsync({ sub: user.id, tenantId: user.tenantId, role: user.role });
    const { exp, iat } = this.jwt.decode<{ exp: number; iat: number }>(accessToken);
    return {
      accessToken,
      expiresInSeconds: exp - iat,
      user: { id: user.id, email: user.email, role: user.role, tenantId: user.tenantId },
    };
  }

  verify(token: string): RequestContext {
    let payload: { sub?: unknown; tenantId?: unknown; role?: unknown };
    try {
      payload = this.jwt.verify(token);
    } catch {
      throw new AppError('UNAUTHENTICATED', 'Invalid or expired token');
    }
    const { sub, tenantId, role } = payload;
    if (typeof sub !== 'string' || typeof tenantId !== 'string' || !ROLES.includes(role as Role)) {
      throw new AppError('UNAUTHENTICATED', 'Invalid or expired token');
    }
    return { userId: sub, tenantId, role: role as Role, actorType: 'USER' };
  }

  private getDummyHash(): Promise<string> {
    return (this.dummyHash ??= hash('dummy-password-for-timing'));
  }

  private assertNotLocked(email: string): void {
    const entry = this.failures.get(email);
    if (!entry) return;
    if (this.clock.now().getTime() - entry.since >= this.throttle.windowMs) {
      this.failures.delete(email);
      return;
    }
    if (entry.count >= this.throttle.maxFailures) {
      throw new AppError('RATE_LIMITED', 'Too many failed attempts. Try again later.');
    }
  }

  private recordFailure(email: string): void {
    const now = this.clock.now().getTime();
    const entry = this.failures.get(email);
    this.failures.set(email, entry ? { count: entry.count + 1, since: entry.since } : { count: 1, since: now });
  }
}
