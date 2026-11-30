<script setup lang="ts">
import { nextStatuses, type OrderDto, type OrderStatus } from '@dashboard/contracts';
import { actionLabel, actionText, STATUS_LABEL, STATUS_STYLE } from './labels';

defineProps<{ orders: OrderDto[]; savingIds: Set<string>; canEdit: boolean }>();
const emit = defineEmits<{ 'change-status': [order: OrderDto, to: OrderStatus] }>();

const number = new Intl.NumberFormat('en');
const date = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const scoreTone = (score: number) => (score >= 75 ? 'bg-rose-600' : score >= 50 ? 'bg-amber-500' : 'bg-slate-400');
</script>

<template>
  <p v-if="orders.length === 0" class="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-600">
    No orders match your filters.
  </p>

  <div v-else class="overflow-hidden rounded-lg border border-slate-200 bg-white">
    <table class="w-full text-left text-sm" role="table">
      <caption class="sr-only">Production orders, sorted as selected. Use the action buttons to change an order's status.</caption>
      <thead class="hidden bg-slate-50 text-xs uppercase tracking-wide text-slate-600 md:table-header-group" role="rowgroup">
        <tr role="row">
          <th scope="col" class="px-4 py-3 font-semibold" role="columnheader">Order ID</th>
          <th scope="col" class="px-4 py-3 font-semibold" role="columnheader">Product</th>
          <th scope="col" class="px-4 py-3 text-right font-semibold" role="columnheader">Quantity</th>
          <th scope="col" class="px-4 py-3 font-semibold" role="columnheader">Status</th>
          <th scope="col" class="px-4 py-3 font-semibold" role="columnheader">Due date</th>
          <th scope="col" class="px-4 py-3 font-semibold" role="columnheader">Priority</th>
          <th v-if="canEdit" scope="col" class="px-4 py-3 font-semibold" role="columnheader">Actions</th>
        </tr>
      </thead>
      <tbody class="block md:table-row-group" role="rowgroup">
        <tr
          v-for="order in orders"
          :key="order.id"
          class="block border-t border-slate-200 p-3 first:border-t-0 md:table-row md:p-0"
          :class="{ 'opacity-60': savingIds.has(order.id) }"
          :aria-busy="savingIds.has(order.id)"
          role="row"
        >
          <td class="flex justify-between gap-3 py-1 whitespace-nowrap font-mono text-xs md:table-cell md:px-4 md:py-3" role="cell" data-label="Order ID">{{ order.code }}</td>
          <td class="flex justify-between gap-3 py-1 font-medium md:table-cell md:px-4 md:py-3" role="cell" data-label="Product">{{ order.productName }}</td>
          <td class="flex justify-between gap-3 py-1 tabular-nums md:table-cell md:px-4 md:py-3 md:text-right" role="cell" data-label="Quantity">{{ number.format(order.quantity) }}</td>
          <td class="flex justify-between gap-3 py-1 md:table-cell md:px-4 md:py-3" role="cell" data-label="Status">
            <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset" :class="STATUS_STYLE[order.status].classes">
              <span aria-hidden="true">{{ STATUS_STYLE[order.status].glyph }}</span>{{ STATUS_LABEL[order.status] }}
            </span>
          </td>
          <td class="flex justify-between gap-3 py-1 md:table-cell md:px-4 md:py-3" role="cell" data-label="Due date">
            <time :datetime="order.dueDate">{{ date(order.dueDate) }}</time>
          </td>
          <td class="flex justify-between gap-3 py-1 md:table-cell md:px-4 md:py-3" role="cell" data-label="Priority">
            <div class="flex flex-col gap-1 md:min-w-40">
              <span class="flex items-center gap-2">
                <span class="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
                  <span class="block h-full rounded-full" :class="scoreTone(order.priority.score)" :style="{ width: `${order.priority.score}%` }" />
                </span>
                <span class="text-xs font-semibold tabular-nums">{{ order.priority.score }}</span>
              </span>
              <span class="text-xs text-slate-600">{{ order.priority.reasons.join(' · ') }}</span>
            </div>
          </td>
          <td v-if="canEdit" class="flex flex-wrap gap-2 py-2 md:table-cell md:px-4 md:py-3" role="cell" data-label="Actions">
            <button
              v-for="to in nextStatuses(order.status)"
              :key="to"
              type="button"
              class="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
              :aria-label="actionLabel(order.status, to, order.code)"
              :disabled="savingIds.has(order.id)"
              @click="emit('change-status', order, to)"
            >
              {{ actionText(to) }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
