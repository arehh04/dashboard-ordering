<script setup lang="ts">
import { createOrderSchema, type CreateOrderInput } from '@dashboard/contracts';
import { nextTick, reactive, ref } from 'vue';
import { ApiError } from '../../services/http';

const props = defineProps<{ submit: (input: CreateOrderInput) => Promise<unknown> }>();

type Field = 'productName' | 'quantity' | 'dueDate';
const LABEL: Record<Field, string> = { productName: 'Product name', quantity: 'Quantity', dueDate: 'Due date' };
const INPUT_ID: Record<Field, string> = { productName: 'order-product', quantity: 'order-quantity', dueDate: 'order-due' };

// v-model on type=number yields a number, or '' when the box is empty.
const form = reactive<{ productName: string; quantity: number | string; dueDate: string }>({ productName: '', quantity: '', dueDate: '' });
const errors = ref<Partial<Record<Field, string>>>({});
const formError = ref<string | null>(null);
const success = ref('');
const saving = ref(false);

const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

function setFieldErrors(list: Array<{ path: string; message: string }>) {
  const next: Partial<Record<Field, string>> = {};
  for (const { path, message } of list) if (path in LABEL && !next[path as Field]) next[path as Field] = `${LABEL[path as Field]} ${message}`;
  errors.value = next;
}

async function focusFirstError() {
  await nextTick();
  const first = (Object.keys(LABEL) as Field[]).find((f) => errors.value[f]);
  if (first) document.getElementById(INPUT_ID[first])?.focus();
}

async function onSubmit() {
  success.value = '';
  formError.value = null;

  const parsed = createOrderSchema.safeParse({
    productName: form.productName,
    quantity: form.quantity === '' || form.quantity === null ? Number.NaN : Number(form.quantity),
    dueDate: form.dueDate,
  });
  if (!parsed.success) {
    setFieldErrors(parsed.error.issues.map((i) => ({ path: String(i.path[0]), message: i.message })));
    return focusFirstError();
  }
  errors.value = {};

  saving.value = true;
  try {
    await props.submit(parsed.data);
    Object.assign(form, { productName: '', quantity: '', dueDate: '' });
    success.value = `Order for ${parsed.data.productName} created.`;
  } catch (e) {
    if (e instanceof ApiError && e.details.length) {
      setFieldErrors(e.details);
      await focusFirstError();
    } else {
      formError.value = e instanceof ApiError ? e.message : 'Could not create the order. Please try again.';
    }
  } finally {
    saving.value = false;
  }
}

const describedBy = (field: Field) => (errors.value[field] ? `${INPUT_ID[field]}-error` : undefined);
const inputClasses = 'mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 aria-[invalid=true]:border-rose-600';
</script>

<template>
  <form class="space-y-4" novalidate aria-labelledby="create-heading" @submit.prevent="onSubmit">
    <h2 id="create-heading" class="text-base font-semibold text-slate-900">New production order</h2>

    <div>
      <label for="order-product" class="block text-sm font-medium text-slate-800">Product name</label>
      <input id="order-product" v-model="form.productName" type="text" autocomplete="off" required maxlength="120" :class="inputClasses" :aria-invalid="errors.productName ? 'true' : undefined" :aria-describedby="describedBy('productName')" />
      <p v-if="errors.productName" id="order-product-error" class="mt-1 text-sm text-rose-700">{{ errors.productName }}</p>
    </div>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div>
        <label for="order-quantity" class="block text-sm font-medium text-slate-800">Quantity</label>
        <input id="order-quantity" v-model="form.quantity" type="number" inputmode="numeric" min="1" step="1" required :class="inputClasses" :aria-invalid="errors.quantity ? 'true' : undefined" :aria-describedby="describedBy('quantity')" />
        <p v-if="errors.quantity" id="order-quantity-error" class="mt-1 text-sm text-rose-700">{{ errors.quantity }}</p>
      </div>
      <div>
        <label for="order-due" class="block text-sm font-medium text-slate-800">Due date</label>
        <input id="order-due" v-model="form.dueDate" type="date" :min="today" required :class="inputClasses" :aria-invalid="errors.dueDate ? 'true' : undefined" :aria-describedby="describedBy('dueDate')" />
        <p v-if="errors.dueDate" id="order-due-error" class="mt-1 text-sm text-rose-700">{{ errors.dueDate }}</p>
      </div>
    </div>

    <p v-if="formError" role="alert" class="rounded-md bg-rose-50 p-3 text-sm text-rose-800">{{ formError }}</p>

    <div class="flex items-center gap-3">
      <button type="submit" :disabled="saving" class="rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60">
        {{ saving ? 'Creating…' : 'Create order' }}
      </button>
      <p role="status" class="text-sm text-emerald-800">{{ success }}</p>
    </div>
  </form>
</template>
