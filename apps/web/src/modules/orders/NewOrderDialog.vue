<script setup lang="ts">
import type { CreateOrderInput } from '@dashboard/contracts';
import { ref, watch } from 'vue';
import OrderForm from './OrderForm.vue';

const props = defineProps<{ open: boolean; submit: (input: CreateOrderInput) => Promise<unknown> }>();
const emit = defineEmits<{ close: [] }>();

const dialog = ref<HTMLDialogElement | null>(null);

watch(
  () => props.open,
  (isOpen) => {
    const el = dialog.value;
    if (!el) return;
    if (isOpen && !el.open) el.showModal?.();
    if (!isOpen && el.open) el.close?.();
  },
);
</script>

<template>
  <dialog ref="dialog" class="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl border border-line bg-card p-0 text-ink shadow-2xl backdrop:bg-ink/40" aria-labelledby="create-heading" @close="emit('close')" @cancel.prevent="emit('close')">
    <div class="p-5 sm:p-6">
      <OrderForm :submit="submit" />
      <div class="mt-4 flex justify-end border-t border-line pt-4">
        <button type="button" class="min-h-10 rounded-lg border border-line px-4 text-sm font-medium hover:bg-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('close')">Close</button>
      </div>
    </div>
  </dialog>
</template>
