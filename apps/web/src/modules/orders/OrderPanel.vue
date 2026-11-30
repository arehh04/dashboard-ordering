<script setup lang="ts">
import type { OrderDto, OrderEventDto, OrderStatus } from '@dashboard/contracts';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { api } from '../../services/api';
import { canMove, daysUntil, dueText, dueTone as toneFor, primaryAction, URGENCY_STYLE, urgencyOf } from './friendly';

const props = defineProps<{ order: OrderDto; canEdit: boolean; saving: boolean; meId?: string }>();
const emit = defineEmits<{ 'change-status': [to: OrderStatus]; close: [] }>();

const number = new Intl.NumberFormat('en');
const heading = ref<HTMLElement | null>(null);
const events = ref<OrderEventDto[]>([]);
const historyState = ref<'loading' | 'ready' | 'failed'>('loading');

const STEPS: ReadonlyArray<{ status: OrderStatus; title: string }> = [
  { status: 'PENDING', title: 'To do' },
  { status: 'IN_PROGRESS', title: 'Doing' },
  { status: 'COMPLETED', title: 'Done' },
];
const TITLE: Record<OrderStatus, string> = { PENDING: 'To do', IN_PROGRESS: 'Doing', COMPLETED: 'Done', CANCELLED: 'Cancelled' };

const closed = computed(() => props.order.status === 'COMPLETED' || props.order.status === 'CANCELLED');
const urgency = computed(() => urgencyOf(props.order.priority.score));
const days = computed(() => daysUntil(props.order.dueDate));
const dateLabel = computed(() => new Date(`${props.order.dueDate}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }));
const dueLine = computed(() => (closed.value ? `Was due ${dateLabel.value}` : dueText(props.order.dueDate)));
const dueTone = computed(() => toneFor(days.value, closed.value));
const chip = computed(() => URGENCY_STYLE[urgency.value]);
const primary = computed(() => (props.canEdit ? primaryAction(props.order.status) : null));
const steps = computed(() => {
  const at = STEPS.findIndex((s) => s.status === props.order.status);
  return STEPS.map((s, i) => ({ ...s, current: i === at, past: at >= 0 && i < at, allowed: props.canEdit && !props.saving && canMove(props.order.status, s.status) }));
});
const reasons = computed(() => (closed.value ? [] : props.order.priority.reasons));
const created = computed(() => new Date(props.order.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }));

const who = (e: OrderEventDto) => (e.actorType === 'AGENT' ? 'the assistant' : e.actorId === props.meId ? 'you' : 'a teammate');
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function describe(e: OrderEventDto): string {
  if (e.type === 'CREATED') return `Created by ${who(e)}`;
  if (e.toStatus === 'COMPLETED') return `Marked done by ${who(e)}`;
  if (e.toStatus === 'CANCELLED') return `Cancelled by ${who(e)}`;
  return `Moved to ${TITLE[e.toStatus]} by ${who(e)}`;
}
const history = computed(() => [...events.value].sort((a, b) => b.at.localeCompare(a.at)).map((e) => ({ id: e.id, text: describe(e), when: when(e.at) })));

let latest = 0;
async function loadHistory() {
  const ticket = ++latest;
  historyState.value = 'loading';
  try {
    const result = await api.orderEvents(props.order.id);
    if (ticket !== latest) return;
    events.value = result;
    historyState.value = 'ready';
  } catch {
    if (ticket === latest) historyState.value = 'failed';
  }
}

// Reload when another order is opened, or when this one changes (its version moves on every status change).
watch(() => [props.order.id, props.order.version], loadHistory, { immediate: true });
watch(() => props.order.id, async () => { await nextTick(); heading.value?.focus(); });
onMounted(() => heading.value?.focus());

// Listen on the document, not the panel: after "Mark done" the focused button disappears and focus falls back to the page,
// and Escape must still close the panel. An open dialog (the cancel confirm) owns Escape, so leave it alone then.
const onEscape = (e: KeyboardEvent) => {
  if (e.key === 'Escape' && !document.querySelector('dialog[open]')) emit('close');
};
onMounted(() => document.addEventListener('keydown', onEscape));
onBeforeUnmount(() => document.removeEventListener('keydown', onEscape));
</script>

<template>
  <aside
    aria-label="Order details"
    class="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-card lg:sticky lg:inset-auto lg:top-4 lg:z-auto lg:max-h-[calc(100vh-2rem)] lg:w-[24.5rem] lg:shrink-0 lg:self-start lg:rounded-xl lg:border lg:border-line lg:shadow-sm"
  >
    <div class="flex items-center gap-2 px-5 pt-4">
      <span class="font-mono text-sm text-ink-soft">{{ order.code }}</span>
      <span v-if="!closed" class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold" :class="chip.classes"><span aria-hidden="true">{{ chip.glyph }}</span>{{ urgency }}</span>
      <span v-else class="text-xs font-medium text-ink-soft">{{ order.status === 'COMPLETED' ? 'Finished' : 'Cancelled' }}</span>
      <button type="button" aria-label="Close details" class="ml-auto grid size-11 place-items-center rounded-full text-ink-soft hover:bg-paper focus-visible:outline-2 focus-visible:outline-brand" @click="emit('close')">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>

    <div class="px-5">
      <h2 ref="heading" tabindex="-1" class="text-2xl font-bold leading-tight focus-visible:outline-none">{{ order.productName }}</h2>
      <p class="mt-1 text-sm" :class="dueTone">{{ dueLine }}<template v-if="!closed"> · {{ dateLabel }}</template></p>
    </div>

    <section class="px-5 pt-5" aria-labelledby="where-title">
      <h3 id="where-title" class="mb-2 text-xs font-bold uppercase tracking-wide text-ink-soft">Where is it?</h3>
      <ol class="grid grid-cols-3 gap-2">
        <li v-for="s in steps" :key="s.status">
          <button
            type="button"
            :data-step="s.status"
            :disabled="!s.allowed"
            :aria-current="s.current ? 'step' : undefined"
            @click="emit('change-status', s.status)"
            class="flex w-full flex-col items-center gap-1.5 rounded-lg border-[1.5px] px-1 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-default"
            :class="s.current ? 'border-brand bg-brand-tint text-ink' : s.allowed ? 'border-line text-ink hover:border-brand' : s.past ? 'border-line text-ink' : 'border-line text-ink-soft'"
          >
            <span aria-hidden="true" class="grid size-6 place-items-center rounded-full text-xs font-bold" :class="s.current || s.past ? 'bg-brand text-white' : 'border border-line text-ink-soft'">{{ s.past ? '✓' : STEPS.findIndex((x) => x.status === s.status) + 1 }}</span>
            {{ s.title }}
          </button>
        </li>
      </ol>
      <p v-if="canEdit && !closed" class="mt-2 text-xs text-ink-soft">Tap a step to move the order.</p>
    </section>

    <dl class="mx-5 mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-line pt-4 text-sm">
      <dt class="text-ink-soft">Quantity</dt><dd class="font-semibold tabular-nums">{{ number.format(order.quantity) }} pcs</dd>
      <dt class="text-ink-soft">Due</dt><dd class="font-semibold">{{ dateLabel }}</dd>
      <dt class="text-ink-soft">Created</dt><dd class="font-semibold">{{ created }}</dd>
    </dl>

    <section v-if="reasons.length" class="mx-5 mt-4 rounded-lg bg-brand-tint p-3.5" aria-labelledby="why-title">
      <h3 id="why-title" class="mb-1.5 text-xs font-bold uppercase tracking-wide text-brand-dark">Why is it {{ urgency }}?</h3>
      <ul class="list-disc space-y-0.5 pl-5 text-sm"><li v-for="r in reasons" :key="r">{{ r }}</li></ul>
    </section>

    <section class="mx-5 mt-4" aria-labelledby="history-title">
      <h3 id="history-title" class="mb-2 text-xs font-bold uppercase tracking-wide text-ink-soft">History</h3>
      <p v-if="historyState === 'loading'" class="text-sm text-ink-soft">Loading…</p>
      <p v-else-if="historyState === 'failed'" class="text-sm text-danger">Couldn't load the history. <button type="button" class="font-medium underline" @click="loadHistory">Try again</button></p>
      <ul v-else class="space-y-2 text-sm">
        <li v-for="h in history" :key="h.id" class="flex items-baseline gap-2"><span aria-hidden="true" class="size-1.5 shrink-0 -translate-y-px rounded-full bg-brand"></span><span>{{ h.text }}</span><span class="ml-auto whitespace-nowrap text-xs text-ink-soft">{{ h.when }}</span></li>
      </ul>
    </section>

    <div v-if="primary || (canEdit && !closed)" class="mt-5 flex items-center gap-2 border-t border-line px-5 py-4">
      <button v-if="primary" type="button" data-primary :disabled="saving" class="min-h-11 flex-1 rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50" @click="emit('change-status', primary.to)">{{ primary.text }}</button>
      <button v-if="canEdit && !closed" type="button" data-cancel :disabled="saving" class="min-h-11 rounded-md px-3 text-sm font-semibold text-danger hover:bg-danger-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:opacity-50" @click="emit('change-status', 'CANCELLED')">Cancel order</button>
    </div>
  </aside>
</template>
