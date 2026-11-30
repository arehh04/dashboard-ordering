<script setup lang="ts">
import type { OrderSummary } from '@dashboard/contracts';
import { computed } from 'vue';

/** Counts come from GET /api/orders/summary, so they cover every order, not just the loaded page. */
const props = defineProps<{ summary: OrderSummary }>();

const RADIUS = 34;
const CIRC = 2 * Math.PI * RADIUS;
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

const s = computed(() => props.summary);
const done = computed(() => s.value.byStatus.COMPLETED);
const percent = computed(() => pct(done.value, s.value.total));
const share = (n: number) => (s.value.total ? (n / s.value.total) * 100 : 0);
const label = computed(() => `${percent.value} percent done: ${done.value} of ${s.value.total} orders finished`);
const segments = computed(() => [
  { key: 'todo', title: 'To do', n: s.value.byStatus.PENDING, bar: 'bg-ink-soft/35', dot: 'bg-ink-soft/50' },
  { key: 'doing', title: 'Doing', n: s.value.byStatus.IN_PROGRESS, bar: 'bg-brand/55', dot: 'bg-brand/60' },
  { key: 'done', title: 'Done', n: done.value, bar: 'bg-brand', dot: 'bg-brand' },
]);
const due = computed(() => [
  { key: 'overdue', n: s.value.due.overdue, text: 'overdue', tone: 'bg-danger-tint text-danger', glyph: '▲' },
  { key: 'today', n: s.value.due.today, text: 'due today', tone: 'bg-danger-tint text-danger', glyph: '▲' },
  { key: 'soon', n: s.value.due.soon, text: 'due in 1 to 2 days', tone: 'bg-warn-tint text-warn', glyph: '●' },
  { key: 'ok', n: s.value.due.onTrack, text: 'on track', tone: 'bg-brand-tint text-brand-dark', glyph: '○' },
]);
const allBySource = computed(() => Object.values(s.value.bySource).reduce((a, b) => a + b, 0));
const assistantShare = computed(() => pct(s.value.bySource.AGENT, allBySource.value));
</script>

<template>
  <section aria-label="Progress" class="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-xl border border-line bg-card p-4 sm:p-5">
    <p v-if="s.total === 0" class="text-sm text-ink-soft">No orders yet. Create one with the assistant or the New order button, and your progress shows up here.</p>
    <template v-else>
      <div class="flex items-center gap-4">
        <svg role="img" :aria-label="label" width="84" height="84" viewBox="0 0 84 84" class="shrink-0">
          <circle cx="42" cy="42" :r="RADIUS" fill="none" stroke="var(--color-line)" stroke-width="9" />
          <circle cx="42" cy="42" :r="RADIUS" fill="none" stroke="var(--color-brand)" stroke-width="9" stroke-linecap="round" :stroke-dasharray="`${(CIRC * percent) / 100} ${CIRC}`" transform="rotate(-90 42 42)" />
          <text x="42" y="47" text-anchor="middle" font-size="18" font-weight="700" fill="var(--color-ink)">{{ percent }}%</text>
        </svg>
        <div>
          <p class="text-xl font-bold leading-tight">{{ done }} of {{ s.total }} done</p>
          <p class="text-sm text-ink-soft">{{ s.total - done }} still open</p>
        </div>
      </div>

      <div class="min-w-64 flex-1">
        <div class="flex h-3 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <template v-for="seg in segments" :key="seg.key"><div v-if="seg.n" data-segment class="h-full transition-[width] duration-300 motion-reduce:transition-none" :class="seg.bar" :style="{ width: `${share(seg.n)}%` }" /></template>
        </div>
        <ul class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <li v-for="seg in segments" :key="seg.key" class="flex items-center gap-1.5"><span aria-hidden="true" class="size-2.5 rounded-full" :class="seg.dot" />{{ seg.title }} <b class="tabular-nums">{{ seg.n }}</b></li>
          <li class="text-ink-soft" :title="`${s.bySource.AGENT} of ${allBySource} orders were created through the assistant`">{{ assistantShare }}% created by the assistant</li>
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
