<script setup lang="ts">
import { ORDER_STATUSES, type OrderStatus } from '@dashboard/contracts';
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth';
import { useOrdersStore } from '../../stores/orders';
import AgentBox from './AgentBox.vue';
import OrderForm from './OrderForm.vue';
import OrderTable from './OrderTable.vue';
import { STATUS_LABEL } from './labels';

const auth = useAuthStore();
const orders = useOrdersStore();
const router = useRouter();

const search = ref(orders.q);
let timer: ReturnType<typeof setTimeout> | undefined;
const onSearch = () => {
  clearTimeout(timer);
  timer = setTimeout(() => orders.applyFilters({ q: search.value }), 300);
};

const pageCount = computed(() => Math.max(1, Math.ceil(orders.total / orders.pageSize)));
const summary = computed(() => (orders.loading ? 'Loading orders…' : `${orders.total} order${orders.total === 1 ? '' : 's'}${orders.total ? `, page ${orders.page} of ${pageCount.value}` : ''}`));

onMounted(() => orders.load());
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
const field = 'mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600';
</script>

<template>
  <header class="flex flex-wrap items-center justify-between gap-3">
    <div>
      <h1 class="text-2xl font-semibold">Production orders</h1>
      <p class="text-sm text-slate-600" aria-live="polite">{{ summary }}</p>
    </div>
    <div class="flex items-center gap-3 text-sm">
      <span class="text-slate-600">{{ auth.user?.email }} · {{ auth.user?.role }}</span>
      <button type="button" class="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" @click="signOut">Sign out</button>
    </div>
  </header>

  <div v-if="orders.error" role="alert" class="mt-4 flex items-start justify-between gap-3 rounded-md bg-rose-50 p-3 text-sm text-rose-900">
    <p>{{ orders.error }}</p>
    <button type="button" class="font-medium underline focus-visible:outline-2 focus-visible:outline-rose-700" @click="orders.dismissError()">Dismiss</button>
  </div>

  <div class="mt-6 grid gap-6 lg:grid-cols-[1fr_22rem]">
    <section aria-label="Order list" class="min-w-0 space-y-4">
      <form class="flex flex-wrap items-end gap-3" role="search" @submit.prevent="orders.applyFilters({ q: search })">
        <div>
          <label for="filter-search" class="block text-sm font-medium">Search</label>
          <input id="filter-search" v-model="search" type="search" placeholder="Product or order ID" :class="field" @input="onSearch" />
        </div>
        <div>
          <label for="filter-status" class="block text-sm font-medium">Status</label>
          <select id="filter-status" :value="orders.status" :class="field" @change="orders.applyFilters({ status: ($event.target as HTMLSelectElement).value as OrderStatus | '' })">
            <option value="">All statuses</option>
            <option v-for="s in ORDER_STATUSES" :key="s" :value="s">{{ STATUS_LABEL[s] }}</option>
          </select>
        </div>
        <div>
          <label for="filter-sort" class="block text-sm font-medium">Sort by</label>
          <select id="filter-sort" :value="orders.sort" :class="field" @change="orders.applyFilters({ sort: ($event.target as HTMLSelectElement).value as (typeof SORTS)[number]['value'] })">
            <option v-for="s in SORTS" :key="s.value" :value="s.value">{{ s.label }}</option>
          </select>
        </div>
      </form>

      <OrderTable :orders="orders.items" :saving-ids="orders.savingIds" :can-edit="auth.canEdit" @change-status="orders.changeStatus" />

      <nav v-if="pageCount > 1" class="flex items-center justify-between" aria-label="Pagination">
        <button type="button" :disabled="orders.page <= 1 || orders.loading" class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" @click="orders.goToPage(orders.page - 1)">Previous</button>
        <span class="text-sm text-slate-600">Page {{ orders.page }} of {{ pageCount }}</span>
        <button type="button" :disabled="orders.page >= pageCount || orders.loading" class="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600" @click="orders.goToPage(orders.page + 1)">Next</button>
      </nav>
    </section>

    <aside v-if="auth.canEdit" class="space-y-6">
      <div class="rounded-lg border border-slate-200 bg-white p-4"><OrderForm :submit="orders.create" /></div>
      <div class="rounded-lg border border-slate-200 bg-white p-4"><AgentBox /></div>
    </aside>
    <aside v-else class="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-600">
      You have read-only access. Ask a manager to create or update orders.
    </aside>
  </div>
</template>
