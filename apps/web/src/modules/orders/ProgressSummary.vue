<script setup lang="ts">
import type { OrderDto } from '@dashboard/contracts';
import { computed } from 'vue';
import { summarize } from './friendly';

const props = defineProps<{ orders: OrderDto[] }>();

const s = computed(() => summarize(props.orders));
const RADIUS = 34;
const CIRC = 2 * Math.PI * RADIUS;
const share = (n: number) => (s.value.total ? (n / s.value.total) * 100 : 0);
const label = computed(() => `${s.value.percent} percent done: ${s.value.done} of ${s.value.total} orders finished`);
const segments = computed(() => [
  { key: 'todo', title: 'To do', n: s.value.todo, bar: 'bg-ink-soft/35', dot: 'bg-ink-soft/50' },
  { key: 'doing', title: 'Doing', n: s.value.doing, bar: 'bg-brand/55', dot: 'bg-brand/60' },
  { key: 'done', title: 'Done', n: s.value.done, bar: 'bg-brand', dot: 'bg-brand' },
]);
const due = computed(() => [
  { key: 'overdue', n: s.value.overdue, text: 'overdue', tone: 'bg-danger-tint text-danger', glyph: '▲' },
  { key: 'today', n: s.value.dueToday, text: 'due today', tone: 'bg-danger-tint text-danger', glyph: '▲' },
  { key: 'soon', n: s.value.dueSoon, text: 'due in 1 to 2 days', tone: 'bg-warn-tint text-warn', glyph: '●' },
  { key: 'ok', n: s.value.onTrack, text: 'on track', tone: 'bg-brand-tint text-brand-dark', glyph: '○' },
]);
</script>

<template>
  <section aria-label="Progress" class="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border border-line bg-card p-4 sm:p-5">
    <p v-if="s.total === 0" class="text-sm text-ink-soft">No orders yet. Create one with the assistant or the New order button, and your progress shows up here.</p>
    <template v-else>
      <div class="flex items-center gap-4">
        <svg role="img" :aria-label="label" width="84" height="84" viewBox="0 0 84 84" class="shrink-0">
          <circle cx="42" cy="42" :r="RADIUS" fill="none" stroke="var(--color-line)" stroke-width="9" />
          <circle cx="42" cy="42" :r="RADIUS" fill="none" stroke="var(--color-brand)" stroke-width="9" stroke-linecap="round" :stroke-dasharray="`${(CIRC * s.percent) / 100} ${CIRC}`" transform="rotate(-90 42 42)" />
          <text x="42" y="47" text-anchor="middle" font-size="18" font-weight="700" fill="var(--color-ink)">{{ s.percent }}%</text>
        </svg>
        <div>
          <p class="text-xl font-bold leading-tight">{{ s.done }} of {{ s.total }} done</p>
          <p class="text-sm text-ink-soft">{{ s.total - s.done }} still open</p>
        </div>
      </div>

      <div class="min-w-64 flex-1">
        <div class="flex h-3 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <template v-for="seg in segments" :key="seg.key"><div v-if="seg.n" data-segment class="h-full transition-[width] duration-300 motion-reduce:transition-none" :class="seg.bar" :style="{ width: `${share(seg.n)}%` }" /></template>
        </div>
        <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <li v-for="seg in segments" :key="seg.key" class="flex items-center gap-1.5"><span aria-hidden="true" class="size-2.5 rounded-full" :class="seg.dot" />{{ seg.title }} <b class="tabular-nums">{{ seg.n }}</b></li>
        </ul>
      </div>

      <ul class="flex flex-wrap gap-2" aria-label="Due dates of open orders">
        <template v-for="d in due" :key="d.key">
          <li v-if="d.n" class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold" :class="d.tone"><span aria-hidden="true">{{ d.glyph }}</span>{{ d.n }} {{ d.text }}</li>
        </template>
      </ul>
    </template>
  </section>
</template>
