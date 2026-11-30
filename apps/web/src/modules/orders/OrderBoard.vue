<script setup lang="ts">
import type { OrderDto, OrderStatus } from '@dashboard/contracts';
import { computed, ref } from 'vue';
import { BOARD_COLUMNS, canMove } from './friendly';
import OrderCard from './OrderCard.vue';

const props = defineProps<{ orders: OrderDto[]; savingIds: Set<string>; canEdit: boolean; showCancelled: boolean; selectedId?: string | null }>();
const emit = defineEmits<{ 'change-status': [order: OrderDto, to: OrderStatus]; open: [order: OrderDto] }>();

const dragging = ref<OrderDto | null>(null);
const over = ref<OrderStatus | null>(null);

const columns = computed(() => {
  const defs = props.showCancelled ? [...BOARD_COLUMNS, { status: 'CANCELLED' as const, title: 'Cancelled', empty: 'No cancelled orders.' }] : BOARD_COLUMNS;
  return defs.map((c) => ({ ...c, items: props.orders.filter((o) => o.status === c.status) }));
});

// Cancelling is never a drop target: it is destructive, so it goes through the confirm step instead.
const accepts = (to: OrderStatus) => !!dragging.value && to !== 'CANCELLED' && canMove(dragging.value.status, to);

function onDragStart(order: OrderDto) {
  if (props.canEdit) dragging.value = order;
}
function onDragEnd() {
  dragging.value = null;
  over.value = null;
}
function onDragOver(e: DragEvent, to: OrderStatus) {
  if (!accepts(to)) return;
  e.preventDefault(); // tells the browser this column is a valid drop target
  over.value = to;
}
function onDrop(e: DragEvent, to: OrderStatus) {
  const order = dragging.value;
  const ok = props.canEdit && order && accepts(to);
  onDragEnd();
  if (!ok) return;
  e.preventDefault();
  emit('change-status', order, to);
}
const hint = (title: string) => `Drop here to move ${dragging.value?.productName} to ${title}`;
</script>

<template>
  <div class="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-4">
    <section
      v-for="col in columns"
      :key="col.status"
      class="min-w-0 rounded-xl p-3 transition-colors"
      :class="over === col.status && accepts(col.status) ? 'bg-brand-tint outline-2 -outline-offset-2 outline-brand' : dragging && !accepts(col.status) && col.status !== dragging.status ? 'bg-column/50' : 'bg-column'"
      :aria-labelledby="`col-${col.status}`"
      @dragover="onDragOver($event, col.status)"
      @dragleave="over === col.status && (over = null)"
      @drop="onDrop($event, col.status)"
    >
      <h2 :id="`col-${col.status}`" class="flex items-center justify-between px-1 pb-3 text-sm font-semibold uppercase tracking-wide text-ink-soft">
        {{ col.title }}
        <span class="rounded-full bg-card px-2 py-0.5 text-xs font-semibold text-ink" :aria-label="`${col.items.length} orders`">{{ col.items.length }}</span>
      </h2>
      <p v-if="over === col.status && accepts(col.status)" class="mb-3 rounded-lg border-2 border-dashed border-brand px-3 py-4 text-center text-sm font-semibold text-brand">{{ hint(col.title) }}</p>
      <ul class="space-y-3">
        <li v-for="o in col.items" :key="o.id" :class="{ 'opacity-40': dragging?.id === o.id }">
          <OrderCard :order="o" :saving="savingIds.has(o.id)" :can-edit="canEdit" :selected="selectedId === o.id" @change-status="(order, to) => emit('change-status', order, to)" @open="emit('open', $event)" @drag-start="onDragStart" @drag-end="onDragEnd" />
        </li>
      </ul>
      <p v-if="col.items.length === 0" class="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-ink-soft">{{ col.empty }}</p>
    </section>
  </div>
</template>
