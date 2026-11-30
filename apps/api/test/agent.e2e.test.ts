import { createTestApp, TestApp } from './support/test-app';

describe('Agent API (e2e)', () => {
  let t: TestApp;
  let manager: string;
  let manager2: string;
  let viewer: string;

  beforeEach(async () => {
    t = await createTestApp();
    manager = await t.login('manager@a.test');
    manager2 = await t.login('manager2@a.test');
    viewer = await t.login('viewer@a.test');
  });
  afterEach(() => t.close());

  const post = (url: string, token: string, payload: unknown, headers: Record<string, string> = {}) =>
    t.app.inject({ method: 'POST', url, payload: payload as never, headers: { authorization: `Bearer ${token}`, ...headers } });
  const propose = (token: string, text: string) => post('/api/agent/propose', token, { text });

  it('proposes without writing, then creates the order on confirm', async () => {
    const proposal = await propose(manager, 'Create an order for 200 steel brackets due in 5 days');
    expect(proposal.statusCode).toBe(201);
    expect(proposal.json().summary).toContain('200 × steel brackets');
    expect(await t.prisma.order.count()).toBe(0);

    const confirmed = await post('/api/agent/confirm', manager, { proposalId: proposal.json().id });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json().order).toMatchObject({ productName: 'steel brackets', quantity: 200, source: 'AGENT' });
    const row = await t.prisma.order.findFirstOrThrow();
    expect(row.tenantId).toBe('tenant-a');
    expect((await t.prisma.orderEvent.findFirstOrThrow()).actorType).toBe('AGENT');
  });

  it('cannot be replayed', async () => {
    const id = (await propose(manager, 'Create an order for 5 gears due tomorrow')).json().id;
    await post('/api/agent/confirm', manager, { proposalId: id });
    const replay = await post('/api/agent/confirm', manager, { proposalId: id });
    expect(replay.statusCode).toBe(409);
    expect(replay.json().error.code).toBe('STALE_PROPOSAL');
    expect(await t.prisma.order.count()).toBe(1);
  });

  it('does not let a different manager confirm someone else\'s proposal', async () => {
    const id = (await propose(manager, 'Create an order for 5 gears due tomorrow')).json().id;
    const res = await post('/api/agent/confirm', manager2, { proposalId: id });
    expect(res.statusCode).toBe(404);
    expect(await t.prisma.order.count()).toBe(0);
  });

  it('refuses a stale proposal after another manager changed the order', async () => {
    const order = (await post('/api/orders', manager, { productName: 'x', quantity: 1, dueDate: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10) })).json();
    const proposal = (await propose(manager, `start ${order.code}`)).json();
    await t.app.inject({ method: 'PATCH', url: `/api/orders/${order.id}`, payload: { status: 'CANCELLED' }, headers: { authorization: `Bearer ${manager2}`, 'if-match': '1' } });
    const res = await post('/api/agent/confirm', manager, { proposalId: proposal.id });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('STALE_PROPOSAL');
    expect((await t.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('CANCELLED');
  });

  it('forbids viewers from proposing', async () => {
    expect((await propose(viewer, 'Create an order for 5 gears due tomorrow')).statusCode).toBe(403);
  });

  it('returns 400 for text it cannot understand', async () => {
    const res = await propose(manager, 'what is the weather');
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('requires authentication', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/api/agent/propose', payload: { text: 'hi' } });
    expect(res.statusCode).toBe(401);
  });
});
