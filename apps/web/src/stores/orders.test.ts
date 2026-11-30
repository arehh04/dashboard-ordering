import { createPinia, setActivePinia } from 'pinia';
import type { OrderDto, OrderSummary } from '@dashboard/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../services/api';
import { ApiError } from '../services/http';
import { useOrdersStore } from './orders';

vi.mock('../services/api', () => ({
  api: { listOrders: vi.fn(), createOrder: vi.fn(), changeStatus: vi.fn(), orderSummary: vi.fn() },
}));
const mocked = vi.mocked(api);

const order = (over: Partial<OrderDto> = {}): OrderDto => ({
  id: 'o1',
  code: 'PO-000001',
  productName: 'Steel bracket',
  quantity: 200,
  dueDate: '2030-06-20',
  status: 'PENDING',
  version: 1,
  source: 'MANUAL',
  createdAt: '2030-06-01T00:00:00.000Z',
  updatedAt: '2030-06-01T00:00:00.000Z',
  priority: { score: 50, reasons: ['Due in 8 days'] },
  ...over,
});
const page = (data: OrderDto[], total = data.length) => ({ data, page: 1, pageSize: 10, total });

describe('orders store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
  });

  it('loads orders and clears the loading flag', async () => {
    mocked.listOrders.mockResolvedValue(page([order()], 25));
    const store = useOrdersStore();
    const loading = store.load();
    expect(store.loading).toBe(true);
    await loading;
    expect(store.loading).toBe(false);
    expect(store.items).toHaveLength(1);
    expect(store.total).toBe(25);
    expect(store.error).toBeNull();
  });

  it('sends the current filters to the API', async () => {
    mocked.listOrders.mockResolvedValue(page([]));
    const store = useOrdersStore();
    store.status = 'IN_PROGRESS';
    store.q = 'gear';
    await store.load();
    expect(mocked.listOrders).toHaveBeenCalledWith(expect.objectContaining({ status: 'IN_PROGRESS', q: 'gear', page: 1, pageSize: 100 }));
  });

  it('exposes a readable error when loading fails', async () => {
    mocked.listOrders.mockRejectedValue(new ApiError(0, 'NETWORK', 'Cannot reach the server.'));
    const store = useOrdersStore();
    await store.load();
    expect(store.error).toBe('Cannot reach the server.');
    expect(store.loading).toBe(false);
  });

  it('shows a status change immediately, then keeps the server version', async () => {
    mocked.listOrders.mockResolvedValue(page([order()]));
    let resolve!: (o: OrderDto) => void;
    mocked.changeStatus.mockReturnValue(new Promise((r) => (resolve = r)));
    const store = useOrdersStore();
    await store.load();

    const pending = store.changeStatus(store.items[0]!, 'IN_PROGRESS');
    expect(store.items[0]?.status).toBe('IN_PROGRESS');
    expect(store.savingIds.has('o1')).toBe(true);

    resolve(order({ status: 'IN_PROGRESS', version: 2 }));
    await pending;
    expect(store.items[0]).toMatchObject({ status: 'IN_PROGRESS', version: 2 });
    expect(store.savingIds.has('o1')).toBe(false);
  });

  it('sends the version the user saw so the server can detect conflicts', async () => {
    mocked.listOrders.mockResolvedValue(page([order({ version: 4 })]));
    mocked.changeStatus.mockResolvedValue(order({ status: 'IN_PROGRESS', version: 5 }));
    const store = useOrdersStore();
    await store.load();
    await store.changeStatus(store.items[0]!, 'IN_PROGRESS');
    expect(mocked.changeStatus).toHaveBeenCalledWith('o1', 'IN_PROGRESS', 4);
  });

  it('rolls back and reports when the change is rejected', async () => {
    mocked.listOrders.mockResolvedValue(page([order()]));
    mocked.changeStatus.mockRejectedValue(new ApiError(409, 'INVALID_TRANSITION', 'Cannot change status from PENDING to COMPLETED'));
    const store = useOrdersStore();
    await store.load();
    await store.changeStatus(store.items[0]!, 'COMPLETED');
    expect(store.items[0]?.status).toBe('PENDING');
    expect(store.error).toBe('Cannot change status from PENDING to COMPLETED');
    expect(store.savingIds.size).toBe(0);
  });

  it('reloads the list after a version conflict so the user sees the latest state', async () => {
    mocked.listOrders.mockResolvedValueOnce(page([order()])).mockResolvedValueOnce(page([order({ status: 'CANCELLED', version: 2 })]));
    mocked.changeStatus.mockRejectedValue(new ApiError(409, 'VERSION_CONFLICT', 'The order was changed by someone else. Reload and try again.'));
    const store = useOrdersStore();
    await store.load();
    await store.changeStatus(store.items[0]!, 'IN_PROGRESS');
    expect(mocked.listOrders).toHaveBeenCalledTimes(2);
    expect(store.items[0]?.status).toBe('CANCELLED');
    expect(store.error).toContain('changed by someone else');
  });

  it('creates an order and refreshes the list', async () => {
    mocked.createOrder.mockResolvedValue(order({ id: 'new' }));
    mocked.listOrders.mockResolvedValue(page([order({ id: 'new' })]));
    const store = useOrdersStore();
    const created = await store.create({ productName: 'x', quantity: 1, dueDate: '2030-06-20' });
    expect(created.id).toBe('new');
    expect(mocked.listOrders).toHaveBeenCalled();
  });

  it('lets form code see validation errors from a failed create', async () => {
    mocked.createOrder.mockRejectedValue(new ApiError(400, 'VALIDATION_ERROR', 'Validation failed', [{ path: 'dueDate', message: 'must not be in the past' }]));
    const store = useOrdersStore();
    await expect(store.create({ productName: 'x', quantity: 1, dueDate: '2001-01-01' })).rejects.toMatchObject({ details: [{ path: 'dueDate' }] });
  });

  it('moves to page 1 when a filter changes', async () => {
    mocked.listOrders.mockResolvedValue(page([]));
    const store = useOrdersStore();
    store.page = 3;
    await store.applyFilters({ status: 'COMPLETED' });
    expect(store.page).toBe(1);
    expect(mocked.listOrders).toHaveBeenCalledWith(expect.objectContaining({ status: 'COMPLETED', page: 1 }));
  });

  it('loads the whole board (up to 100) in board view and 10 per page in list view', async () => {
    mocked.listOrders.mockResolvedValue(page([order()]));
    const store = useOrdersStore();
    await store.setView('board');
    expect(mocked.listOrders).toHaveBeenLastCalledWith(expect.objectContaining({ pageSize: 100, page: 1 }));
    await store.setView('list');
    expect(mocked.listOrders).toHaveBeenLastCalledWith(expect.objectContaining({ pageSize: 10, page: 1 }));
  });

  describe('summary', () => {
    const summary: OrderSummary = { total: 3, byStatus: { PENDING: 1, IN_PROGRESS: 1, COMPLETED: 1, CANCELLED: 0 }, bySource: { MANUAL: 3, AGENT: 0, LEGACY_SYNC: 0 }, due: { overdue: 0, today: 0, soon: 1, onTrack: 1 } };

    it('fetches the tenant-wide summary from the server when orders load', async () => {
      mocked.listOrders.mockResolvedValue(page([order()]));
      mocked.orderSummary.mockResolvedValue(summary);
      const store = useOrdersStore();
      await store.load();
      await vi.waitFor(() => expect(store.summary).toEqual(summary));
    });

    it('refreshes the summary after a successful status change', async () => {
      mocked.listOrders.mockResolvedValue(page([order()]));
      mocked.orderSummary.mockResolvedValue(summary);
      mocked.changeStatus.mockResolvedValue(order({ status: 'IN_PROGRESS', version: 2 }));
      const store = useOrdersStore();
      await store.load();
      mocked.orderSummary.mockClear();
      await store.changeStatus(store.items[0]!, 'IN_PROGRESS');
      expect(mocked.orderSummary).toHaveBeenCalledTimes(1);
    });

    it('never breaks the board when the summary cannot load', async () => {
      mocked.listOrders.mockResolvedValue(page([order()]));
      mocked.orderSummary.mockRejectedValue(new ApiError(500, 'INTERNAL', 'boom'));
      const store = useOrdersStore();
      await store.load();
      await new Promise((r) => setTimeout(r, 0));
      expect(store.items).toHaveLength(1);
      expect(store.error).toBeNull();
      expect(store.summary).toBeNull();
    });
  });
});
