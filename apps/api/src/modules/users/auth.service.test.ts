import { JwtService } from '@nestjs/jwt';
import { hash } from '@node-rs/argon2';
import { AppError } from '../../common/errors';
import { AuthService } from './auth.service';
import { UserRecord, UserRepository } from './user.repository';

class FakeUsers extends UserRepository {
  constructor(private users: UserRecord[]) {
    super();
  }
  async findByEmail(email: string) {
    return this.users.find((u) => u.email === email) ?? null;
  }
}

const SECRET = 'test-secret-test-secret-test-secret';
let now = new Date('2030-01-01T00:00:00.000Z');
const clock = { now: () => now };

async function setup() {
  const manager: UserRecord = { id: 'u1', tenantId: 't1', email: 'manager@acme.test', role: 'manager', passwordHash: await hash('correct-horse') };
  const jwt = new JwtService({ secret: SECRET, signOptions: { expiresIn: '15m' } });
  return { manager, service: new AuthService(new FakeUsers([manager]), jwt, clock, { maxFailures: 3, windowMs: 15 * 60_000 }) };
}

describe('AuthService', () => {
  beforeEach(() => {
    now = new Date('2030-01-01T00:00:00.000Z');
  });

  it('stores passwords as Argon2id hashes', async () => {
    const { manager } = await setup();
    expect(manager.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('logs in with correct credentials and returns a verifiable short-lived token', async () => {
    const { service } = await setup();
    const res = await service.login('manager@acme.test', 'correct-horse');
    expect(res.user).toEqual({ id: 'u1', email: 'manager@acme.test', role: 'manager', tenantId: 't1' });
    expect(res.expiresInSeconds).toBe(900);
    expect(service.verify(res.accessToken)).toEqual({ tenantId: 't1', userId: 'u1', role: 'manager', actorType: 'USER' });
  });

  it('gives the same generic error for a wrong password and an unknown email', async () => {
    const { service } = await setup();
    const wrong = await service.login('manager@acme.test', 'nope').catch((e) => e);
    const unknown = await service.login('ghost@acme.test', 'nope').catch((e) => e);
    expect(wrong).toBeInstanceOf(AppError);
    expect(wrong).toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(unknown.message).toBe(wrong.message);
  });

  it('locks an account after repeated failures, even for the right password', async () => {
    const { service } = await setup();
    for (let i = 0; i < 3; i++) await service.login('manager@acme.test', 'bad').catch(() => undefined);
    await expect(service.login('manager@acme.test', 'correct-horse')).rejects.toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('lets the account try again once the window has passed', async () => {
    const { service } = await setup();
    for (let i = 0; i < 3; i++) await service.login('manager@acme.test', 'bad').catch(() => undefined);
    now = new Date(now.getTime() + 16 * 60_000);
    await expect(service.login('manager@acme.test', 'correct-horse')).resolves.toBeDefined();
  });

  it('rejects a tampered, malformed or expired token', async () => {
    const { service, manager } = await setup();
    const { accessToken } = await service.login('manager@acme.test', 'correct-horse');
    expect(() => service.verify(accessToken + 'x')).toThrow(AppError);
    expect(() => service.verify('not-a-token')).toThrow(AppError);
    const expired = new JwtService({ secret: SECRET }).sign({ sub: manager.id, tenantId: 't1', role: 'manager' }, { expiresIn: -10 });
    expect(() => service.verify(expired)).toThrow(AppError);
  });

  it('rejects a token carrying an unknown role', async () => {
    const { service } = await setup();
    const forged = new JwtService({ secret: SECRET }).sign({ sub: 'u1', tenantId: 't1', role: 'admin' });
    expect(() => service.verify(forged)).toThrow(AppError);
  });
});
