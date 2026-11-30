<script setup lang="ts">
import type { ProposalDto } from '@dashboard/contracts';
import { ref } from 'vue';
import { api } from '../../services/api';
import { ApiError } from '../../services/http';
import { useOrdersStore } from '../../stores/orders';

const orders = useOrdersStore();
const text = ref('');
const proposal = ref<ProposalDto | null>(null);
const busy = ref(false);
const error = ref<string | null>(null);
const done = ref('');

const EXAMPLES = ['Create an order for 200 steel brackets due Friday', 'Start PO-000002'];
const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');

async function ask() {
  error.value = null;
  done.value = '';
  proposal.value = null;
  if (!text.value.trim()) return;
  busy.value = true;
  try {
    proposal.value = await api.propose(text.value.trim());
  } catch (e) {
    error.value = messageOf(e);
  } finally {
    busy.value = false;
  }
}

async function confirm() {
  if (!proposal.value) return;
  busy.value = true;
  error.value = null;
  try {
    const { order } = await api.confirm(proposal.value.id);
    done.value = `Done: ${proposal.value.summary} (${order.code}).`;
    text.value = '';
    await orders.load();
  } catch (e) {
    error.value = messageOf(e);
  } finally {
    proposal.value = null; // a proposal is single-use: after any attempt the user asks again
    busy.value = false;
  }
}

const dismiss = () => {
  proposal.value = null;
};

const useExample = (example: string) => {
  text.value = example;
  document.getElementById('agent-text')?.focus();
};

const onKey = (e: KeyboardEvent) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    void ask();
  }
};
</script>

<template>
  <section aria-labelledby="agent-heading" class="rounded-2xl border border-line bg-card p-4 shadow-sm sm:p-5">
    <h2 id="agent-heading" class="text-lg font-semibold">What do you need done?</h2>
    <p class="mt-0.5 text-sm text-ink-soft">Just say it. I'll show you what I'd do, and nothing changes until you confirm.</p>

    <form class="mt-3 flex flex-col gap-2 sm:flex-row" @submit.prevent="ask">
      <label for="agent-text" class="sr-only">Tell the assistant what you need</label>
      <textarea
        id="agent-text"
        v-model="text"
        rows="1"
        maxlength="500"
        class="block min-h-12 w-full flex-1 resize-none rounded-xl border border-line bg-paper px-4 py-3 text-base placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand"
        placeholder="Tell me what you need…"
        @keydown="onKey"
      />
      <button type="submit" :disabled="busy || !text.trim()" class="min-h-12 rounded-xl bg-brand px-6 text-base font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50">
        {{ busy && !proposal ? 'Thinking…' : 'Ask' }}
      </button>
    </form>

    <div v-if="!proposal && !text" class="mt-3 flex flex-wrap gap-2" aria-label="Examples">
      <button v-for="e in EXAMPLES" :key="e" type="button" class="rounded-full border border-line bg-paper px-3 py-1 text-sm text-ink-soft hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="useExample(e)">{{ e }}</button>
    </div>

    <div v-if="proposal" class="mt-4 rounded-xl border border-brand/30 bg-brand-tint p-4" aria-live="polite">
      <p class="text-xs font-semibold uppercase tracking-wide text-brand">I'm about to</p>
      <p class="mt-1 text-base font-medium">{{ proposal.summary }}</p>
      <div class="mt-3 flex gap-2">
        <button type="button" data-action="confirm" :disabled="busy" class="min-h-11 rounded-lg bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50" @click="confirm">Confirm</button>
        <button type="button" data-action="dismiss" class="min-h-11 rounded-lg border border-line bg-card px-5 text-sm font-medium hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="dismiss">Not now</button>
      </div>
    </div>

    <p v-if="error" role="alert" class="mt-3 rounded-lg bg-danger-tint p-3 text-sm text-danger">{{ error }}</p>
    <p role="status" class="mt-3 text-sm text-brand-dark empty:hidden">{{ done }}</p>
  </section>
</template>
