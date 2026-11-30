import type { CreateOrderInput, ListOrdersQuery, OrderDto, OrderStatus, OrderSummary } from '@dashboard/contracts';
import { defineStore } from 'pinia';
import { reactive, ref } from 'vue';
import { api } from '../services/api';
import { ApiError } from '../services/http';

const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

export const useOrdersStore = defineStore('orders', () => {
  const items = ref<OrderDto[]>([]);
  const total = ref(0);
  const page = ref(1);
  const view = ref<'board' | 'list'>('board');
  const pageSize = ref(100); // board shows everything at once; list view pages at 10
  const status = ref<OrderStatus | ''>('');
  const q = ref('');
  const sort = ref<ListOrdersQuery['sort']>('priority');
  const loading = ref(false);
  const error = ref<string | null>(null);
  const savingIds = reactive(new Set<string>());
  const summary = ref<OrderSummary | null>(null);
  let latestLoad = 0;

  /** Tenant-wide counts come from the server, so they stay right however many orders exist. Best effort: never blocks the board. */
  async function loadSummary() {
    try {
      summary.value = await api.orderSummary();
    } catch {
      /* keep the last good summary; the board itself is unaffected */
    }
  }

  async function load() {
    void loadSummary();
    const ticket = ++latestLoad; // ignore a slower, older response if filters changed meanwhile
    loading.value = true;
    try {
      const result = await api.listOrders({ status: status.value || undefined, q: q.value || undefined, page: page.value, pageSize: pageSize.value, sort: sort.value });
      if (ticket !== latestLoad) return;
      items.value = result.data;
      total.value = result.total;
      error.value = null;
    } catch (e) {
      if (ticket === latestLoad) error.value = messageOf(e);
    } finally {
      if (ticket === latestLoad) loading.value = false;
    }
  }

  async function applyFilters(next: { status?: OrderStatus | ''; q?: string; sort?: ListOrdersQuery['sort'] }) {
    if (next.status !== undefined) status.value = next.status;
    if (next.q !== undefined) q.value = next.q;
    if (next.sort !== undefined) sort.value = next.sort;
    page.value = 1;
    await load();
  }

  async function setView(next: 'board' | 'list') {
    view.value = next;
    pageSize.value = next === 'board' ? 100 : 10;
    page.value = 1;
    await load();
  }

  async function goToPage(n: number) {
    page.value = n;
    await load();
  }

  async function create(input: CreateOrderInput): Promise<OrderDto> {
    const created = await api.createOrder(input); // errors propagate so the form can show field messages
    await load();
    return created;
  }

  async function changeStatus(order: OrderDto, to: OrderStatus) {
    const index = items.value.findIndex((o) => o.id === order.id);
    if (index < 0 || savingIds.has(order.id)) return;
    const snapshot = items.value[index]!;
    items.value[index] = { ...snapshot, status: to }; // optimistic
    savingIds.add(order.id);
    error.value = null;
    try {
      const updated = await api.changeStatus(order.id, to, snapshot.version);
      const now = items.value.findIndex((o) => o.id === order.id);
      if (now >= 0) items.value[now] = updated;
      void loadSummary();
    } catch (e) {
      const now = items.value.findIndex((o) => o.id === order.id);
      if (now >= 0) items.value[now] = snapshot; // roll back
      error.value = messageOf(e);
      if (e instanceof ApiError && e.code === 'VERSION_CONFLICT') {
        const message = error.value;
        await load();
        error.value = message; // keep the explanation visible after the refresh
      }
    } finally {
      savingIds.delete(order.id);
    }
  }

  const dismissError = () => {
    error.value = null;
  };

  return { items, summary, total, page, pageSize, view, status, q, sort, loading, error, savingIds, load, loadSummary, applyFilters, setView, goToPage, create, changeStatus, dismissError };
});
