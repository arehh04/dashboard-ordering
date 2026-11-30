import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../services/api';
import { ApiError, setToken } from '../services/http';
import { useAuthStore } from './auth';

vi.mock('../services/api', () => ({ api: { login: vi.fn() } }));
vi.mock('../services/http', async (importOriginal) => ({ ...(await importOriginal<typeof import('../services/http')>()), setToken: vi.fn() }));

const response = (role: 'manager' | 'viewer') => ({ accessToken: 'tok', expiresInSeconds: 900, user: { id: 'u1', email: 'a@b.co', role, tenantId: 't1' } });

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
  });

  it('keeps the token in the HTTP client (memory) and exposes the user after login', async () => {
    vi.mocked(api.login).mockResolvedValue(response('manager'));
    const auth = useAuthStore();
    await auth.login('a@b.co', 'pw');
    expect(setToken).toHaveBeenCalledWith('tok');
    expect(auth.isAuthenticated).toBe(true);
    expect(auth.canEdit).toBe(true);
  });

  it('gives viewers read-only access', async () => {
    vi.mocked(api.login).mockResolvedValue(response('viewer'));
    const auth = useAuthStore();
    await auth.login('a@b.co', 'pw');
    expect(auth.canEdit).toBe(false);
  });

  it('stays logged out when login fails', async () => {
    vi.mocked(api.login).mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Invalid email or password'));
    const auth = useAuthStore();
    await expect(auth.login('a@b.co', 'bad')).rejects.toThrow('Invalid email or password');
    expect(auth.isAuthenticated).toBe(false);
  });

  it('forgets the token and user on logout', async () => {
    vi.mocked(api.login).mockResolvedValue(response('manager'));
    const auth = useAuthStore();
    await auth.login('a@b.co', 'pw');
    auth.logout();
    expect(setToken).toHaveBeenLastCalledWith(null);
    expect(auth.isAuthenticated).toBe(false);
  });
});
