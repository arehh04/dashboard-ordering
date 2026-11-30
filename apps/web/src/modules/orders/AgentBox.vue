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
</script>

<template>
  <section aria-labelledby="agent-heading" class="space-y-3">
    <h2 id="agent-heading" class="text-base font-semibold text-slate-900">Ask the assistant</h2>
    <p class="text-sm text-slate-600">Describe what you need. Nothing changes until you confirm. Try <em>"Create an order for 200 steel brackets due Friday"</em> or <em>"start PO-000002"</em>.</p>

    <form class="space-y-2" @submit.prevent="ask">
      <label for="agent-text" class="sr-only">Request for the assistant</label>
      <textarea id="agent-text" v-model="text" rows="2" maxlength="500" class="block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600" placeholder="Type a request…" />
      <button type="submit" :disabled="busy || !text.trim()" class="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 disabled:opacity-50">
        {{ busy && !proposal ? 'Thinking…' : 'Propose' }}
      </button>
    </form>

    <div v-if="proposal" class="rounded-md border border-indigo-200 bg-indigo-50 p-3" aria-live="polite">
      <p class="text-sm font-medium text-indigo-950">The assistant will:</p>
      <p class="mt-1 text-sm text-indigo-950">{{ proposal.summary }}</p>
      <div class="mt-3 flex gap-2">
        <button type="button" data-action="confirm" :disabled="busy" class="rounded-md bg-indigo-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-50" @click="confirm">Confirm</button>
        <button type="button" data-action="dismiss" class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" @click="dismiss">Dismiss</button>
      </div>
    </div>

    <p v-if="error" role="alert" class="rounded-md bg-rose-50 p-3 text-sm text-rose-800">{{ error }}</p>
    <p role="status" class="text-sm text-emerald-800">{{ done }}</p>
  </section>
</template>
