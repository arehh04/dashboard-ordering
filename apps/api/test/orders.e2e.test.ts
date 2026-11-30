import { createTestApp, PASSWORD, TestApp } from './support/test-app';

const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const order = { productName: 'Steel bracket', quantity: 200, dueDate: future(10) };

describe('Orders API (e2e)', () => {
  let t: TestApp;
  let manager: string;
  let manager2: string;
  let viewer: string;
  let otherTenant: string;

  beforeEach(async () => {
    t = await createTestApp();
    manager = await t.login('manager@a.test');
    manager2 = await t.login('manager2@a.test');
    viewer = await t.login('viewer@a.test');
    otherTenant = await t.login('manager@b.test');
  });
  afterEach(() => t.close());

  const call = (method: 'GET' | 'POST' | 'PATCH', url: string, token?: string, payload?: unknown, headers: Record<string, string> = {}) =>
    t.app.inject({ method, url, payload: payload as never, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });

  describe('health, errors and CORS', () => {
    it('serves /api/health without auth', async () => {
      const res = await call('GET', '/api/health');
      expect(res.statusCode).toBe(200);
    });

    it('uses the standard error shape for unknown routes', async () => {
      const res = await call('GET', '/api/nope', manager);
      expect(res.statusCode).toBe(404);
      expect(res.json().error.code).toBe('NOT_FOUND');
    });

    it('returns 400 in the standard shape for malformed JSON', async () => {
      const res = await t.app.inject({ method: 'POST', url: '/api/orders', payload: '{"productName":', headers: { authorization: `Bearer ${manager}`, 'content-type': 'application/json' } });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('allows only configured CORS origins', async () => {
      const ok = await t.app.inject({ method: 'OPTIONS', url: '/api/orders', headers: { origin: 'http://allowed.test', 'access-control-request-method': 'GET' } });
      expect(ok.headers['access-control-allow-origin']).toBe('http://allowed.test');
      const bad = await t.app.inject({ method: 'OPTIONS', url: '/api/orders', headers: { origin: 'http://evil.test', 'access-control-request-method': 'GET' } });
      expect(bad.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('authentication', () => {
    it('returns 401 without a token and with a bad token', async () => {
      expect((await call('GET', '/api/orders')).statusCode).toBe(401);
      const bad = await call('GET', '/api/orders', 'garbage');
      expect(bad.statusCode).toBe(401);
      expect(bad.json().error.code).toBe('UNAUTHENTICATED');
    });

    it('rejects a wrong password with a generic message', async () => {
      const res = await call('POST', '/api/auth/login', undefined, { email: 'manager@a.test', password: 'wrong' });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.message).toBe('Invalid email or password');
    });

    it('rate limits login attempts per IP', async () => {
      const results = [];
      for (let i = 0; i < 12; i++) {
        results.push((await call('POST', '/api/auth/login', undefined, { email: `u${i}@a.test`, password: 'x' }, { 'x-forwarded-for': '203.0.113.9' })).statusCode);
      }
      expect(results.slice(0, 10).every((s) => s === 401)).toBe(true);
      expect(results[11]).toBe(429);
    });

    it('does not expose the password hash on login', async () => {
      const res = await call('POST', '/api/auth/login', undefined, { email: 'manager@a.test', password: PASSWORD });
      expect(JSON.stringify(res.json())).not.toContain('argon2');
    });
  });

  describe('POST /api/orders', () => {
    it('creates an order for a manager and ignores a client-supplied tenantId', async () => {
      const res = await call('POST', '/api/orders', manager, { ...order, tenantId: 'tenant-b', status: 'COMPLETED' });
      expect(res.statusCode).toBe(201);
      expect(res.json()).toMatchObject({ code: 'PO-000001', status: 'PENDING', version: 1, source: 'MANUAL' });
      const row = await t.prisma.order.findFirstOrThrow();
      expect(row.tenantId).toBe('tenant-a');
    });

    it('returns 400 with field details for invalid input', async () => {
      const res = await call('POST', '/api/orders', manager, { productName: '', quantity: 0, dueDate: '2030-02-30' });
      expect(res.statusCode).toBe(400);
      const { error } = res.json();
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.details.map((d: { path: string }) => d.path).sort()).toEqual(['dueDate', 'productName', 'quantity']);
    });

    it('rejects a due date in the past', async () => {
      const res = await call('POST', '/api/orders', manager, { ...order, dueDate: '2001-01-01' });
      expect(res.statusCode).toBe(400);
    });

    it('forbids a viewer', async () => {
      expect((await call('POST', '/api/orders', viewer, order)).statusCode).toBe(403);
    });
  });

  describe('GET /api/orders', () => {
    it('lists orders with a priority, for viewers too', async () => {
      await call('POST', '/api/orders', manager, order);
      const res = await call('GET', '/api/orders?pageSize=5', viewer);
      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body).toMatchObject({ page: 1, pageSize: 5, total: 1 });
      expect(body.data[0].priority.score).toBeGreaterThan(0);
      expect(body.data[0].priority.reasons.length).toBeGreaterThan(0);
    });

    it('rejects pageSize above the maximum', async () => {
      expect((await call('GET', '/api/orders?pageSize=500', manager)).statusCode).toBe(400);
    });

    it('never shows another tenant\'s orders', async () => {
      await call('POST', '/api/orders', manager, order);
      const res = await call('GET', '/api/orders', otherTenant);
      expect(res.json().total).toBe(0);
    });
  });

  describe('PATCH /api/orders/:id', () => {
    const create = async () => (await call('POST', '/api/orders', manager, order)).json();

    it('changes status when If-Match carries the current version', async () => {
      const { id } = await create();
      const res = await call('PATCH', `/api/orders/${id}`, manager, { status: 'IN_PROGRESS' }, { 'if-match': '1' });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ status: 'IN_PROGRESS', version: 2 });
    });

    it('accepts a quoted If-Match value', async () => {
      const { id } = await create();
      const res = await call('PATCH', `/api/orders/${id}`, manager, { status: 'IN_PROGRESS' }, { 'if-match': '"1"' });
      expect(res.statusCode).toBe(200);
    });

    it('requires If-Match', async () => {
      const { id } = await create();
      const res = await call('PATCH', `/api/orders/${id}`, manager, { status: 'IN_PROGRESS' });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 409 INVALID_TRANSITION for an illegal move', async () => {
      const { id } = await create();
      const res = await call('PATCH', `/api/orders/${id}`, manager, { status: 'COMPLETED' }, { 'if-match': '1' });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('INVALID_TRANSITION');
    });

    it('returns 409 VERSION_CONFLICT when another manager got there first', async () => {
      const { id } = await create();
      await call('PATCH', `/api/orders/${id}`, manager2, { status: 'IN_PROGRESS' }, { 'if-match': '1' });
      const res = await call('PATCH', `/api/orders/${id}`, manager, { status: 'CANCELLED' }, { 'if-match': '1' });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('VERSION_CONFLICT');
    });

    it('returns 404 for another tenant\'s order and leaves it unchanged', async () => {
      const { id } = await create();
      const res = await call('PATCH', `/api/orders/${id}`, otherTenant, { status: 'IN_PROGRESS' }, { 'if-match': '1' });
      expect(res.statusCode).toBe(404);
      expect((await t.prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('PENDING');
    });

    it('forbids a viewer', async () => {
      const { id } = await create();
      const res = await call('PATCH', `/api/orders/${id}`, viewer, { status: 'IN_PROGRESS' }, { 'if-match': '1' });
      expect(res.statusCode).toBe(403);
    });

    it('exposes the audit trail', async () => {
      const { id } = await create();
      await call('PATCH', `/api/orders/${id}`, manager, { status: 'IN_PROGRESS' }, { 'if-match': '1' });
      const res = await call('GET', `/api/orders/${id}/events`, viewer);
      expect(res.json().map((e: { type: string }) => e.type)).toEqual(['CREATED', 'STATUS_CHANGED']);
    });
  });

  describe('GET /api/orders/summary', () => {
    it('returns tenant-scoped counts to any signed-in role, and is not mistaken for an order id', async () => {
      await call('POST', '/api/orders', manager, order);
      await call('POST', '/api/orders', otherTenant, order);
      const res = await call('GET', '/api/orders/summary', viewer);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ total: 1, byStatus: { PENDING: 1 }, due: { onTrack: 1 } });
      expect((await call('GET', '/api/orders/summary')).statusCode).toBe(401);
    });
  });
});
