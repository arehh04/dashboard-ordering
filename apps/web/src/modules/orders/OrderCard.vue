<script setup lang="ts">
import type { OrderDto, OrderStatus } from '@dashboard/contracts';
import { computed, ref } from 'vue';
import { daysUntil, dueText, primaryAction, secondaryActions, urgencyOf } from './friendly';

const props = defineProps<{ order: OrderDto; saving: boolean; canEdit: boolean; selected?: boolean }>();
const emit = defineEmits<{ 'change-status': [order: OrderDto, to: OrderStatus]; open: [order: OrderDto]; 'drag-start': [order: OrderDto]; 'drag-end': [] }>();

const number = new Intl.NumberFormat('en');
const open = ref(false);

const closed = computed(() => props.order.status === 'COMPLETED' || props.order.status === 'CANCELLED');
const urgency = computed(() => urgencyOf(props.order.priority.score));
const days = computed(() => daysUntil(props.order.dueDate));
const dueTone = computed(() => (closed.value ? 'text-ink-soft' : days.value < 0 ? 'font-semibold text-danger' : days.value <= 2 ? 'font-semibold text-warn' : 'text-ink-soft'));
const chip = computed(() => ({ Urgent: ['bg-danger-tint text-danger', '▲'], Soon: ['bg-warn-tint text-warn', '●'], Normal: ['bg-brand-tint text-brand-dark', '○'] })[urgency.value]);
const draggable = computed(() => props.canEdit && !closed.value && !props.saving);
const primary = computed(() => (props.canEdit ? primaryAction(props.order.status) : null));
const more = computed(() => (props.canEdit ? secondaryActions(props.order.status) : []));
// The due date has its own line, so keep only the other reasons (e.g. quantity) here.
const why = computed(() => props.order.priority.reasons.filter((r) => !/^due|overdue/i.test(r)).join(' · '));
const dueLabel = computed(() => (closed.value ? `Was due ${new Date(`${props.order.dueDate}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}` : dueText(props.order.dueDate)));

function run(to: OrderStatus) {
  open.value = false;
  emit('change-status', props.order, to);
}
</script>

<template>
  <article
    class="lift relative rounded-lg border bg-card p-4"
    :class="[selected ? 'border-brand ring-1 ring-brand' : 'border-line', { 'opacity-60': saving, 'cursor-grab': draggable }]"
    :draggable="draggable"
    :aria-busy="saving"
    :aria-label="`${order.productName}, ${order.code}`"
    @dragstart="draggable && emit('drag-start', order)"
    @dragend="emit('drag-end')"
  >
    <div class="flex items-center justify-between gap-2">
      <span class="flex items-center gap-1.5">
        <svg v-if="draggable" data-grip aria-hidden="true" width="12" height="16" viewBox="0 0 12 16" fill="currentColor" class="text-ink-soft/70"><circle cx="3" cy="3" r="1.4" /><circle cx="9" cy="3" r="1.4" /><circle cx="3" cy="8" r="1.4" /><circle cx="9" cy="8" r="1.4" /><circle cx="3" cy="13" r="1.4" /><circle cx="9" cy="13" r="1.4" /></svg>
        <span class="font-mono text-xs text-ink-soft">{{ order.code }}</span>
      </span>
      <span v-if="!closed" class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold" :class="chip[0]" :title="why"><span aria-hidden="true">{{ chip[1] }}</span>{{ urgency }}</span>
      <span v-else class="text-xs font-medium text-ink-soft">{{ order.status === 'COMPLETED' ? 'Finished' : 'Cancelled' }}</span>
    </div>

    <h3 class="mt-2 text-base font-semibold leading-snug">
      <button type="button" class="text-left after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand" @click="emit('open', order)">{{ order.productName }}</button>
    </h3>
    <p class="mt-1 text-sm text-ink-soft"><span class="tabular-nums">{{ number.format(order.quantity) }}</span> pcs</p>
    <p class="mt-1 text-sm" :class="dueTone"><time :datetime="order.dueDate">{{ dueLabel }}</time></p>
    <p v-if="!closed && why" class="mt-1 text-xs text-ink-soft">{{ why }}</p>

    <div v-if="primary || more.length" class="relative z-10 mt-3 flex items-center gap-2">
      <button
        v-if="primary"
        type="button"
        class="min-h-10 flex-1 rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50"
        :aria-label="`${primary.text} ${order.productName} (${order.code})`"
        :disabled="saving"
        @click="run(primary.to)"
      >
        {{ primary.text }}
      </button>
      <div v-if="more.length" class="relative">
        <button
          type="button"
          class="min-h-10 rounded-lg border border-line px-3 text-sm font-medium hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          :aria-expanded="open"
          :aria-label="`More actions for ${order.code}`"
          :disabled="saving"
          @click="open = !open"
          @keydown.esc="open = false"
        >
          More
        </button>
        <ul v-if="open" class="absolute right-0 z-10 mt-1 w-48 rounded-lg border border-line bg-card p-1 shadow-lg" role="menu">
          <li v-for="a in more" :key="a.to" role="none">
            <button type="button" role="menuitem" class="block w-full rounded-md px-3 py-2 text-left text-sm hover:bg-paper focus-visible:outline-2 focus-visible:outline-brand" :class="{ 'text-danger': a.to === 'CANCELLED' }" @click="run(a.to)">{{ a.text }}</button>
          </li>
        </ul>
      </div>
    </div>
  </article>
</template>
