import { loginSchema } from './auth';

describe('loginSchema', () => {
  it('normalises the email', () => {
    expect(loginSchema.parse({ email: '  Manager@Acme.test ', password: 'x' }).email).toBe('manager@acme.test');
  });
  it('rejects a malformed email and an empty password', () => {
    expect(loginSchema.safeParse({ email: 'nope', password: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'a@b.co', password: '' }).success).toBe(false);
  });
});
