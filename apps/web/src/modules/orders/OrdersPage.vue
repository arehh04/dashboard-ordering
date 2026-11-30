<script setup lang="ts">
import { ORDER_STATUSES, type OrderDto, type OrderStatus } from '@dashboard/contracts';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth';
import { useOrdersStore } from '../../stores/orders';
import AgentBox from './AgentBox.vue';
import { useBoardActions } from './boardActions';
import ConfirmDialog from './ConfirmDialog.vue';
import { daysUntil } from './friendly';
import NewOrderDialog from './NewOrderDialog.vue';
import OrderBoard from './OrderBoard.vue';
import OrderPanel from './OrderPanel.vue';
import OrderTable from './OrderTable.vue';
import ProgressSummary from './ProgressSummary.vue';
import WelcomeStrip from './WelcomeStrip.vue';
import { STATUS_LABEL } from './labels';

const auth = useAuthStore();
const orders = useOrdersStore();
const router = useRouter();

const search = ref(orders.q);
const showCancelled = ref(false);
const creating = ref(false);
const selectedId = ref<string | null>(null);
const selected = computed(() => orders.items.find((o) => o.id === selectedId.value) ?? null); // always the live copy, so the panel follows status changes
const actions = useBoardActions(orders);
const change = (order: OrderDto, to: OrderStatus) => actions.request(order, to);
let timer: ReturnType<typeof setTimeout> | undefined;
const onSearch = () => {
  clearTimeout(timer);
  timer = setTimeout(() => orders.applyFilters({ q: search.value }), 300);
};

const pageCount = computed(() => Math.max(1, Math.ceil(orders.total / orders.pageSize)));
const open = computed(() => orders.items.filter((o) => o.status === 'PENDING' || o.status === 'IN_PROGRESS'));
const stats = computed(() => ({
  late: open.value.filter((o) => daysUntil(o.dueDate) < 0).length,
  soon: open.value.filter((o) => daysUntil(o.dueDate) >= 0 && daysUntil(o.dueDate) <= 2).length,
  doing: orders.items.filter((o) => o.status === 'IN_PROGRESS').length,
  done: orders.items.filter((o) => o.status === 'COMPLETED').length,
}));
const greeting = computed(() => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
});
const name = computed(() => (auth.user?.email ?? '').split('@')[0]);

onMounted(() => orders.setView(orders.view));
onBeforeUnmount(() => clearTimeout(timer));

async function signOut() {
  auth.logout();
  await router.push({ name: 'login' });
}

const SORTS = [
  { value: 'priority', label: 'Priority (highest first)' },
  { value: 'dueDate', label: 'Due date (soonest)' },
  { value: '-createdAt', label: 'Newest first' },
] as const;
const field = 'block min-h-10 rounded-lg border border-line bg-card px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand';
const toggle = (active: boolean) => `min-h-10 px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${active ? 'bg-brand text-white' : 'bg-card text-ink hover:bg-paper'}`;
</script>

<template>
  <header class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex items-center gap-3">
      <span class="grid size-10 place-items-center rounded-xl bg-brand text-lg font-bold text-white" aria-hidden="true">S</span>
      <div>
        <p class="text-lg font-bold leading-tight">SuDu Orders</p>
        <p class="text-xs text-ink-soft">Production planning</p>
      </div>
    </div>
    <div class="flex items-center gap-3 text-sm">
      <button v-if="auth.canEdit" type="button" class="min-h-10 rounded-lg border border-brand px-4 font-semibold text-brand hover:bg-brand-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="creating = true">+ New order</button>
      <span class="hidden text-ink-soft sm:inline">{{ auth.user?.email }} · {{ auth.user?.role }}</span>
      <button type="button" class="min-h-10 rounded-lg border border-line bg-card px-3 font-medium hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="signOut">Sign out</button>
    </div>
  </header>

  <section class="mt-8" aria-labelledby="page-title">
    <h1 id="page-title" class="text-3xl font-bold tracking-tight">{{ greeting }}, {{ name }}</h1>
    <p class="mt-1 text-ink-soft" aria-live="polite">
      <template v-if="orders.loading && orders.items.length === 0">Loading your orders…</template>
      <template v-else-if="stats.late || stats.soon">
        <strong v-if="stats.late" class="text-danger">{{ stats.late }} overdue</strong><span v-if="stats.late && stats.soon">, </span><strong v-if="stats.soon" class="text-warn">{{ stats.soon }} due within 2 days</strong>.
        Start with the most urgent card in To do.
      </template>
      <template v-else>You're on top of things. Nothing is overdue or due in the next 2 days.</template>
    </p>
  </section>

  <div v-if="orders.error" role="alert" class="mt-4 flex items-start justify-between gap-3 rounded-lg bg-danger-tint p-3 text-sm text-danger">
    <p>{{ orders.error }}</p>
    <button type="button" class="font-medium underline focus-visible:outline-2 focus-visible:outline-danger" @click="orders.dismissError()">Dismiss</button>
  </div>

  <div class="mt-5"><AgentBox v-if="auth.canEdit" /><p v-else class="rounded-xl border border-line bg-card p-4 text-sm text-ink-soft">You have read-only access. Ask a manager to create or update orders.</p></div>

  <div v-if="auth.canEdit && orders.view === 'board'" class="mt-4"><WelcomeStrip /></div>
  <div v-if="orders.view === 'board' && !(orders.loading && orders.items.length === 0)" class="mt-4"><ProgressSummary :orders="orders.items" /></div>

  <section aria-label="Orders" class="mt-6 space-y-4">
    <div class="flex flex-wrap items-end gap-3">
      <form class="flex flex-wrap items-end gap-3" role="search" @submit.prevent="orders.applyFilters({ q: search })">
        <div>
          <label for="filter-search" class="sr-only">Search orders</label>
          <input id="filter-search" v-model="search" type="search" placeholder="Search product or order ID" :class="[field, 'w-64']" @input="onSearch" />
        </div>
        <template v-if="orders.view === 'list'">
          <div>
            <label for="filter-status" class="sr-only">Status</label>
            <select id="filter-status" :value="orders.status" :class="field" @change="orders.applyFilters({ status: ($event.target as HTMLSelectElement).value as OrderStatus | '' })">
              <option value="">All statuses</option>
              <option v-for="s in ORDER_STATUSES" :key="s" :value="s">{{ STATUS_LABEL[s] }}</option>
            </select>
          </div>
          <div>
            <label for="filter-sort" class="sr-only">Sort by</label>
            <select id="filter-sort" :value="orders.sort" :class="field" @change="orders.applyFilters({ sort: ($event.target as HTMLSelectElement).value as (typeof SORTS)[number]['value'] })">
              <option v-for="s in SORTS" :key="s.value" :value="s.value">{{ s.label }}</option>
            </select>
          </div>
        </template>
      </form>

      <label v-if="orders.view === 'board'" class="flex min-h-10 items-center gap-2 text-sm text-ink-soft">
        <input v-model="showCancelled" type="checkbox" class="size-4 accent-brand" /> Show cancelled
      </label>

      <div class="ml-auto inline-flex overflow-hidden rounded-lg border border-line" role="group" aria-label="View">
        <button type="button" :class="toggle(orders.view === 'board')" :aria-pressed="orders.view === 'board'" @click="orders.setView('board')">Board</button>
        <button type="button" :class="toggle(orders.view === 'list')" :aria-pressed="orders.view === 'list'" @click="orders.setView('list')">List</button>
      </div>
    </div>

    <div v-if="orders.view === 'board'" class="flex items-start gap-5">
      <div class="min-w-0 flex-1">
        <OrderBoard :orders="orders.items" :saving-ids="orders.savingIds" :can-edit="auth.canEdit" :show-cancelled="showCancelled" :selected-id="selectedId" @change-status="change" @open="selectedId = $event.id" />
      </div>
      <OrderPanel v-if="selected" :key="selected.id" :order="selected" :can-edit="auth.canEdit" :saving="orders.savingIds.has(selected.id)" :me-id="auth.user?.id" @change-status="change(selected, $event)" @close="selectedId = null" />
    </div>

    <template v-else>
      <OrderTable :orders="orders.items" :saving-ids="orders.savingIds" :can-edit="auth.canEdit" @change-status="change" />
      <nav v-if="pageCount > 1" class="flex items-center justify-between" aria-label="Pagination">
        <button type="button" :disabled="orders.page <= 1 || orders.loading" class="min-h-10 rounded-lg border border-line bg-card px-4 text-sm font-medium hover:bg-paper disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="orders.goToPage(orders.page - 1)">Previous</button>
        <span class="text-sm text-ink-soft">Page {{ orders.page }} of {{ pageCount }}</span>
        <button type="button" :disabled="orders.page >= pageCount || orders.loading" class="min-h-10 rounded-lg border border-line bg-card px-4 text-sm font-medium hover:bg-paper disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="orders.goToPage(orders.page + 1)">Next</button>
      </nav>
    </template>
  </section>

  <NewOrderDialog :open="creating" :submit="orders.create" @close="creating = false" />

  <ConfirmDialog
    :open="actions.pendingCancel.value !== null"
    :title="`Cancel ${actions.pendingCancel.value?.productName ?? 'this order'}?`"
    body="A cancelled order can't be reopened. Choose Keep order if you're not sure."
    confirm-text="Cancel order"
    keep-text="Keep order"
    @confirm="actions.confirmCancel()"
    @cancel="actions.keepOrder()"
  />

  <div role="status" class="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4">
    <div v-if="actions.toast.value" class="pointer-events-auto flex items-center gap-4 rounded-xl bg-ink py-2.5 pl-4 pr-2.5 text-sm text-white shadow-xl">
      <span>{{ actions.toast.value.text }}</span>
      <button v-if="actions.toast.value.canUndo" type="button" class="min-h-10 rounded-md border border-white/60 px-3 font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" @click="actions.undo()">Undo</button>
      <button v-else type="button" aria-label="Dismiss message" class="grid size-10 place-items-center rounded-md hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white" @click="actions.dismissToast()">✕</button>
    </div>
  </div>
</template>
