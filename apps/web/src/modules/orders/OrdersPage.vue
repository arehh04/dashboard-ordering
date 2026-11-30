<script setup lang="ts">
import { ORDER_STATUSES, type OrderStatus } from '@dashboard/contracts';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth';
import { useOrdersStore } from '../../stores/orders';
import AgentBox from './AgentBox.vue';
import { daysUntil } from './friendly';
import NewOrderDialog from './NewOrderDialog.vue';
import OrderBoard from './OrderBoard.vue';
import OrderTable from './OrderTable.vue';
import { STATUS_LABEL } from './labels';

const auth = useAuthStore();
const orders = useOrdersStore();
const router = useRouter();

const search = ref(orders.q);
const showCancelled = ref(false);
const creating = ref(false);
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

  <section aria-label="Orders" class="mt-8 space-y-4">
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

    <OrderBoard v-if="orders.view === 'board'" :orders="orders.items" :saving-ids="orders.savingIds" :can-edit="auth.canEdit" :show-cancelled="showCancelled" @change-status="orders.changeStatus" />

    <template v-else>
      <OrderTable :orders="orders.items" :saving-ids="orders.savingIds" :can-edit="auth.canEdit" @change-status="orders.changeStatus" />
      <nav v-if="pageCount > 1" class="flex items-center justify-between" aria-label="Pagination">
        <button type="button" :disabled="orders.page <= 1 || orders.loading" class="min-h-10 rounded-lg border border-line bg-card px-4 text-sm font-medium hover:bg-paper disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="orders.goToPage(orders.page - 1)">Previous</button>
        <span class="text-sm text-ink-soft">Page {{ orders.page }} of {{ pageCount }}</span>
        <button type="button" :disabled="orders.page >= pageCount || orders.loading" class="min-h-10 rounded-lg border border-line bg-card px-4 text-sm font-medium hover:bg-paper disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="orders.goToPage(orders.page + 1)">Next</button>
      </nav>
    </template>
  </section>

  <NewOrderDialog :open="creating" :submit="orders.create" @close="creating = false" />
</template>
