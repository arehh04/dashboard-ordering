import type { Page, Route } from '@playwright/test';
import type { LoginResponse, OrderDto, OrderEventDto, OrderPage, OrderSource, OrderStatus, OrderSummary, ProposalDto } from '@dashboard/contracts';

/**
 * A stand-in for the real API: plain if/else over method and path, with a few orders held in memory.
 * It exists so the browser tests need no database and no server, and stay fast and repeatable.
 * It is NOT a second implementation of the business rules; the real ones are proved by the API's own tests.
 * The only rule copied here is the lifecycle, which the UI mirrors (see `ORDER_TRANSITIONS` in packages/contracts).
 */

const DAY = 86_400_000;
export const PASSWORD = 'Passw0rd!demo';
export const MANAGER = { id: 'u-manager', email: 'manager@acme.test', role: 'manager', tenantId: 't-acme' } as const;
export const VIEWER = { id: 'u-viewer', email: 'viewer@acme.test', role: 'viewer', tenantId: 't-acme' } as const;

/** YYYY-MM-DD for today plus `days`, in the browser's (and this process's) local timezone, like the app does. */
export const dayFromToday = (days: number): string => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000 + days * DAY).toISOString().slice(0, 10);
};

const LEGAL: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['PENDING', 'COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

interface Seed {
  productName: string;
  quantity: number;
  due: number;
  status: OrderStatus;
}
const SEED: Seed[] = [
  { productName: 'Steel brackets', quantity: 200, due: -1, status: 'PENDING' },
  { productName: 'Hydraulic valves', quantity: 50, due: 1, status: 'IN_PROGRESS' },
  { productName: 'Control panels', quantity: 12, due: 5, status: 'PENDING' },
  { productName: 'Gearbox housings', quantity: 300, due: 9, status: 'COMPLETED' },
  { productName: 'Wiring harness', quantity: 1200, due: 3, status: 'PENDING' },
];

export interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
  ifMatch: string | null;
}

interface Forced {
  method: string;
  pathPattern: RegExp;
  status: number;
  code: string;
  message: string;
}

export class MockApi {
  orders: OrderDto[] = [];
  events: OrderEventDto[] = [];
  /** Every call the page made, in order, so a test can prove what was (or was not) sent. */
  requests: RecordedRequest[] = [];
  /** Calls no branch below knew about. A test fails if this is not empty, so a new endpoint cannot slip by. */
  unmocked: string[] = [];
  private proposals = new Map<string, { run: () => OrderDto }>();
  private forced: Forced[] = [];
  private counter = 0;
  private user: LoginResponse['user'] | null = null;

  constructor() {
    SEED.forEach((seed, index) => {
      const order = this.build(seed.productName, seed.quantity, dayFromToday(seed.due), seed.status, 'MANUAL', 72 - index);
      this.orders.push(order);
      this.log(order, 'CREATED', null, 'PENDING', 'USER', 72 - index);
      if (seed.status !== 'PENDING') this.log(order, 'STATUS_CHANGED', 'PENDING', seed.status, 'USER', 24);
    });
  }

  /** Make the next matching call fail, for example a 409 when two people edit the same order. */
  failNext(method: string, pathPattern: RegExp, status: number, code: string, message: string) {
    this.forced.push({ method, pathPattern, status, code, message });
  }

  async install(page: Page) {
    await page.route('**/api/**', (route) => this.handle(route));
  }

  // --- the if/else "server" -------------------------------------------------

  private async handle(route: Route) {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname;
    const body = request.postDataJSON() as Record<string, unknown> | null;
    const ifMatch = request.headers()['if-match'] ?? null;
    this.requests.push({ method, path, body, ifMatch });

    const forcedIndex = this.forced.findIndex((f) => f.method === method && f.pathPattern.test(path));
    if (forcedIndex >= 0) {
      const [f] = this.forced.splice(forcedIndex, 1);
      return this.fail(route, f!.status, f!.code, f!.message);
    }

    if (method === 'POST' && path === '/api/auth/login') {
      const email = String(body?.email ?? '').toLowerCase();
      const known = [MANAGER, VIEWER].find((u) => u.email === email);
      if (!known || body?.password !== PASSWORD) return this.fail(route, 401, 'INVALID_CREDENTIALS', 'Wrong email or password.');
      this.user = known;
      return this.ok(route, { accessToken: 'mock-token', expiresInSeconds: 900, user: known } satisfies LoginResponse);
    }

    // Everything below needs a signed-in user, like the real guard.
    if (request.headers().authorization !== 'Bearer mock-token') return this.fail(route, 401, 'UNAUTHORIZED', 'Please sign in.');
    const canEdit = this.user?.role === 'manager';

    if (method === 'GET' && path === '/api/orders/summary') return this.ok(route, this.summary());

    if (method === 'GET' && path === '/api/orders') {
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const status = url.searchParams.get('status');
      const sort = url.searchParams.get('sort') ?? '-createdAt';
      let rows = this.orders.filter((o) => (!status || o.status === status) && (!q || `${o.productName} ${o.code}`.toLowerCase().includes(q)));
      if (sort === 'priority') rows = [...rows].sort((a, b) => b.priority.score - a.priority.score);
      else if (sort === 'dueDate') rows = [...rows].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      else rows = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
      const page = Number(url.searchParams.get('page') ?? 1);
      return this.ok(route, { data: rows.slice((page - 1) * pageSize, page * pageSize), page, pageSize, total: rows.length } satisfies OrderPage);
    }

    if (method === 'POST' && path === '/api/orders') {
      if (!canEdit) return this.fail(route, 403, 'FORBIDDEN', 'Your role cannot do this.');
      const problems = this.validate(body);
      if (problems.length) return this.fail(route, 400, 'VALIDATION_FAILED', 'Some fields need fixing.', problems);
      const order = this.add(String(body!.productName).trim(), Number(body!.quantity), String(body!.dueDate), 'MANUAL');
      return this.ok(route, order, 201);
    }

    const events = path.match(/^\/api\/orders\/([^/]+)\/events$/);
    if (method === 'GET' && events) {
      return this.ok(route, this.events.filter((e) => e.orderId === events[1]));
    }

    const one = path.match(/^\/api\/orders\/([^/]+)$/);
    if (method === 'PATCH' && one) {
      if (!canEdit) return this.fail(route, 403, 'FORBIDDEN', 'Your role cannot do this.');
      const order = this.orders.find((o) => o.id === one[1]);
      if (!order) return this.fail(route, 404, 'NOT_FOUND', 'That order no longer exists.');
      if (ifMatch !== String(order.version)) return this.fail(route, 409, 'VERSION_CONFLICT', 'Someone else changed this order. It has been refreshed.');
      const to = body?.status as OrderStatus;
      if (!LEGAL[order.status].includes(to)) return this.fail(route, 409, 'ILLEGAL_TRANSITION', `An order that is ${order.status} cannot become ${to}.`);
      return this.ok(route, this.move(order, to, 'USER'));
    }

    if (method === 'POST' && path === '/api/agent/propose') {
      if (!canEdit) return this.fail(route, 403, 'FORBIDDEN', 'Your role cannot do this.');
      return this.propose(route, String(body?.text ?? ''));
    }

    if (method === 'POST' && path === '/api/agent/confirm') {
      const proposal = this.proposals.get(String(body?.proposalId));
      if (!proposal) return this.fail(route, 409, 'STALE_PROPOSAL', 'That suggestion expired. Please ask again.');
      this.proposals.delete(String(body?.proposalId));
      return this.ok(route, { order: proposal.run() });
    }

    this.unmocked.push(`${method} ${path}`);
    return this.fail(route, 404, 'NOT_MOCKED', `No mock for ${method} ${path}`);
  }

  /** The assistant: a couple of sentence shapes are understood, anything else is politely refused. */
  private async propose(route: Route, text: string) {
    const create = text.match(/create an order for (\d+) (.+?) due (.+)$/i);
    const start = text.match(/^start (PO-\d{6})$/i);
    const id = `prop-${++this.counter}`;
    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();

    if (create) {
      const [, qty, product, when] = create;
      const due = /friday/i.test(when!) ? dayFromToday(4) : dayFromToday(7);
      this.proposals.set(id, { run: () => this.add(product!, Number(qty), due, 'AGENT') });
      return this.ok(route, { id, action: 'create_order', summary: `Create an order for ${qty} ${product} due ${due}`, payload: {}, expiresAt } satisfies ProposalDto);
    }
    if (start) {
      const order = this.orders.find((o) => o.code === start[1]!.toUpperCase());
      if (!order) return this.fail(route, 404, 'NOT_FOUND', `I can't find ${start[1]}.`);
      this.proposals.set(id, { run: () => this.move(order, 'IN_PROGRESS', 'AGENT') });
      return this.ok(route, { id, action: 'update_order_status', summary: `Move ${order.code} (${order.productName}) to In progress`, payload: {}, expiresAt } satisfies ProposalDto);
    }
    return this.fail(route, 422, 'NOT_UNDERSTOOD', 'Sorry, I could not work out what to do. Try "Create an order for 200 brackets due Friday".');
  }

  // --- state helpers -----------------------------------------------------------

  private build(productName: string, quantity: number, dueDate: string, status: OrderStatus, source: OrderSource, hoursAgo = 0): OrderDto {
    const n = ++this.counter;
    const order: OrderDto = {
      id: `o-${n}`,
      code: `PO-${String(n).padStart(6, '0')}`,
      productName,
      quantity,
      dueDate,
      status,
      version: 1,
      source,
      createdAt: ago(hoursAgo),
      updatedAt: ago(hoursAgo),
      priority: { score: 0, reasons: [] },
    };
    order.priority = this.priority(order);
    return order;
  }

  private add(productName: string, quantity: number, dueDate: string, source: OrderSource): OrderDto {
    const order = this.build(productName, quantity, dueDate, 'PENDING', source);
    this.orders.push(order);
    this.log(order, 'CREATED', null, 'PENDING', source === 'AGENT' ? 'AGENT' : 'USER');
    return order;
  }

  private move(order: OrderDto, to: OrderStatus, by: 'USER' | 'AGENT'): OrderDto {
    const from = order.status;
    order.status = to;
    order.version += 1;
    order.updatedAt = new Date().toISOString();
    order.priority = this.priority(order);
    this.log(order, 'STATUS_CHANGED', from, to, by);
    return { ...order };
  }

  private log(order: OrderDto, type: OrderEventDto['type'], from: OrderStatus | null, to: OrderStatus, by: 'USER' | 'AGENT', hoursAgo = 0) {
    this.events.push({ id: `e-${this.events.length + 1}`, orderId: order.id, type, fromStatus: from, toStatus: to, actorId: by === 'AGENT' ? 'agent' : MANAGER.id, actorType: by, at: ago(hoursAgo) });
  }

  private priority(order: OrderDto) {
    const days = Math.round((Date.parse(`${order.dueDate}T00:00:00Z`) - Date.parse(`${dayFromToday(0)}T00:00:00Z`)) / DAY);
    const reasons: string[] = [];
    let score = 20;
    if (days < 0) (score = 95), reasons.push(`Overdue by ${-days} day${days === -1 ? '' : 's'}`);
    else if (days <= 1) (score = 80), reasons.push('Due within a day');
    else if (days <= 3) (score = 60), reasons.push(`Due in ${days} days`);
    else reasons.push(`Due in ${days} days`);
    if (order.quantity >= 1000) (score += 5), reasons.push('Large quantity (1,000+ pieces)');
    return { score: order.status === 'PENDING' || order.status === 'IN_PROGRESS' ? score : 0, reasons };
  }

  private summary(): OrderSummary {
    const live = this.orders.filter((o) => o.status !== 'CANCELLED');
    const count = (s: OrderStatus) => this.orders.filter((o) => o.status === s).length;
    const bySource = (s: OrderSource) => live.filter((o) => o.source === s).length;
    const open = live.filter((o) => o.status === 'PENDING' || o.status === 'IN_PROGRESS');
    const days = (o: OrderDto) => Math.round((Date.parse(`${o.dueDate}T00:00:00Z`) - Date.parse(`${dayFromToday(0)}T00:00:00Z`)) / DAY);
    return {
      total: live.length,
      byStatus: { PENDING: count('PENDING'), IN_PROGRESS: count('IN_PROGRESS'), COMPLETED: count('COMPLETED'), CANCELLED: count('CANCELLED') },
      bySource: { MANUAL: bySource('MANUAL'), AGENT: bySource('AGENT'), LEGACY_SYNC: bySource('LEGACY_SYNC') },
      due: {
        overdue: open.filter((o) => days(o) < 0).length,
        today: open.filter((o) => days(o) === 0).length,
        soon: open.filter((o) => days(o) >= 1 && days(o) <= 2).length,
        onTrack: open.filter((o) => days(o) > 2).length,
      },
    };
  }

  private validate(body: Record<string, unknown> | null) {
    const problems: Array<{ path: string; message: string }> = [];
    if (!String(body?.productName ?? '').trim()) problems.push({ path: 'productName', message: 'is required' });
    const qty = Number(body?.quantity);
    if (!Number.isInteger(qty) || qty < 1) problems.push({ path: 'quantity', message: 'must be greater than 0' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body?.dueDate ?? ''))) problems.push({ path: 'dueDate', message: 'must be a valid date' });
    return problems;
  }

  private ok(route: Route, json: unknown, status = 200) {
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
  }

  private fail(route: Route, status: number, code: string, message: string, details: unknown[] = []) {
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { code, message, details } }) });
  }
}
