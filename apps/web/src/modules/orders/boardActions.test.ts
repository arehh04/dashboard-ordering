import type { OrderDto, OrderStatus } from '@dashboard/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import { useBoardActions } from './boardActions';

const order = (over: Partial<OrderDto> = {}): OrderDto => ({
  id: 'o1', code: 'PO-000001', productName: 'Gear housing', quantity: 40, dueDate: '2099-06-20', status: 'PENDING', version: 1, source: 'MANUAL',
  createdAt: '2030-06-01T00:00:00.000Z', updatedAt: '2030-06-01T00:00:00.000Z', priority: { score: 50, reasons: [] }, ...over,
});

function fakeStore(items: OrderDto[]) {
  const store = reactive({
    items,
    error: null as string | null,
    changeStatus: vi.fn(async (o: OrderDto, to: OrderStatus) => {
      const i = store.items.findIndex((x) => x.id === o.id);
      store.items[i] = { ...store.items[i]!, status: to, version: store.items[i]!.version + 1 };
    }),
  });
  return store;
}

describe('useBoardActions', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('moves the order and says what happened, with Undo when the lifecycle allows it', async () => {
    const store = fakeStore([order()]);
    const a = useBoardActions(store);
    await a.request(store.items[0]!, 'IN_PROGRESS');
    expect(a.toast.value?.text).toBe('Gear housing moved to Doing');
    expect(a.toast.value?.canUndo).toBe(true);
    await a.undo();
    expect(store.changeStatus).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'o1', version: 2 }), 'PENDING'); // uses the fresh version
    expect(a.toast.value).toBeNull();
  });

  it('offers no Undo for Mark done, because finished is final', async () => {
    const store = fakeStore([order({ status: 'IN_PROGRESS' })]);
    const a = useBoardActions(store);
    await a.request(store.items[0]!, 'COMPLETED');
    expect(a.toast.value).toMatchObject({ text: 'Gear housing marked done', canUndo: false });
  });

  it('asks before cancelling, and only cancels after the person confirms', async () => {
    const store = fakeStore([order()]);
    const a = useBoardActions(store);
    await a.request(store.items[0]!, 'CANCELLED');
    expect(a.pendingCancel.value?.id).toBe('o1');
    expect(store.changeStatus).not.toHaveBeenCalled();
    await a.confirmCancel();
    expect(store.changeStatus).toHaveBeenCalledWith(expect.anything(), 'CANCELLED');
    expect(a.pendingCancel.value).toBeNull();
    expect(a.toast.value?.text).toBe('Gear housing cancelled');
  });

  it('keeps the order when the person backs out of cancelling', async () => {
    const store = fakeStore([order()]);
    const a = useBoardActions(store);
    await a.request(store.items[0]!, 'CANCELLED');
    a.keepOrder();
    expect(a.pendingCancel.value).toBeNull();
    expect(store.changeStatus).not.toHaveBeenCalled();
  });

  it('shows no success message when the move failed', async () => {
    const store = fakeStore([order()]);
    store.changeStatus.mockImplementationOnce(async () => { store.error = 'Someone else changed it'; });
    const a = useBoardActions(store);
    await a.request(store.items[0]!, 'IN_PROGRESS');
    expect(a.toast.value).toBeNull();
  });

  it('hides the message by itself after a few seconds', async () => {
    const store = fakeStore([order()]);
    const a = useBoardActions(store);
    await a.request(store.items[0]!, 'IN_PROGRESS');
    vi.advanceTimersByTime(8_000);
    expect(a.toast.value).toBeNull();
  });
});
