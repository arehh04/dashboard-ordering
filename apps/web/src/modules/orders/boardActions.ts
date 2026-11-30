import type { OrderDto, OrderStatus } from '@dashboard/contracts';
import { onBeforeUnmount, ref } from 'vue';
import { moveMessage, undoTarget } from './friendly';

interface StoreLike {
  items: OrderDto[];
  error: string | null;
  changeStatus: (order: OrderDto, to: OrderStatus) => Promise<void>;
}

interface Toast {
  text: string;
  canUndo: boolean;
}

const TOAST_MS = 8_000;

/** Glue between the board and the store: cancel needs a confirm, other moves give feedback and (where allowed) Undo. */
export function useBoardActions(store: StoreLike) {
  const toast = ref<Toast | null>(null);
  const pendingCancel = ref<OrderDto | null>(null);
  let undoOf: { id: string; to: OrderStatus } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function show(next: Toast | null) {
    clearTimeout(timer);
    toast.value = next;
    if (next) timer = setTimeout(() => ((toast.value = null), (undoOf = null)), TOAST_MS);
  }

  async function move(order: OrderDto, to: OrderStatus) {
    const back = undoTarget(order.status, to);
    await store.changeStatus(order, to);
    if (store.error) return; // the page already shows the error; do not also claim success
    undoOf = back ? { id: order.id, to: back } : null;
    show({ text: moveMessage(order.productName, to), canUndo: back !== null });
  }

  async function request(order: OrderDto, to: OrderStatus) {
    if (to === 'CANCELLED') {
      pendingCancel.value = order; // cancelling is final, so ask first
      return;
    }
    await move(order, to);
  }

  async function confirmCancel() {
    const order = pendingCancel.value;
    pendingCancel.value = null;
    if (order) await move(order, 'CANCELLED');
  }

  const keepOrder = () => {
    pendingCancel.value = null;
  };

  async function undo() {
    const target = undoOf;
    show(null);
    undoOf = null;
    const fresh = target && store.items.find((o) => o.id === target.id); // the version moved on after the first change
    if (target && fresh) await store.changeStatus(fresh, target.to);
  }

  onBeforeUnmount(() => clearTimeout(timer));
  return { toast, pendingCancel, request, confirmCancel, keepOrder, undo, dismissToast: () => show(null) };
}
