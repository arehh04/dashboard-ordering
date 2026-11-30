<script setup lang="ts">
import type { OrderDto, OrderStatus } from '@dashboard/contracts';
import { computed } from 'vue';
import { BOARD_COLUMNS } from './friendly';
import OrderCard from './OrderCard.vue';

const props = defineProps<{ orders: OrderDto[]; savingIds: Set<string>; canEdit: boolean; showCancelled: boolean }>();
const emit = defineEmits<{ 'change-status': [order: OrderDto, to: OrderStatus] }>();

const columns = computed(() => {
  const defs = props.showCancelled ? [...BOARD_COLUMNS, { status: 'CANCELLED' as const, title: 'Cancelled', empty: 'No cancelled orders.' }] : BOARD_COLUMNS;
  return defs.map((c) => ({ ...c, items: props.orders.filter((o) => o.status === c.status) }));
});
</script>

<template>
  <div class="grid gap-4 md:grid-cols-3" :class="{ 'xl:grid-cols-4': showCancelled }">
    <section v-for="col in columns" :key="col.status" class="min-w-0 rounded-2xl bg-brand-tint/50 p-3" :aria-labelledby="`col-${col.status}`">
      <h2 :id="`col-${col.status}`" class="flex items-center justify-between px-1 pb-3 text-sm font-semibold uppercase tracking-wide text-ink-soft">
        {{ col.title }}
        <span class="rounded-full bg-card px-2 py-0.5 text-xs font-semibold text-ink" :aria-label="`${col.items.length} orders`">{{ col.items.length }}</span>
      </h2>
      <ul class="space-y-3">
        <li v-for="o in col.items" :key="o.id"><OrderCard :order="o" :saving="savingIds.has(o.id)" :can-edit="canEdit" @change-status="(order, to) => emit('change-status', order, to)" /></li>
      </ul>
      <p v-if="col.items.length === 0" class="rounded-xl border border-dashed border-line px-3 py-6 text-center text-sm text-ink-soft">{{ col.empty }}</p>
    </section>
  </div>
</template>
