<script setup lang="ts">
import { ref, watch } from 'vue';

const props = defineProps<{ open: boolean; title: string; body: string; confirmText: string; keepText: string }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();

const dialog = ref<HTMLDialogElement | null>(null);

// The safe choice gets the focus, so pressing Enter by accident never confirms.
watch(
  () => props.open,
  (isOpen) => {
    const el = dialog.value;
    if (!el) return;
    if (isOpen && !el.open) el.showModal?.();
    if (!isOpen && el.open) el.close?.();
  },
  { flush: 'post' },
);
</script>

<template>
  <dialog ref="dialog" class="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-line bg-card p-0 text-ink shadow-2xl backdrop:bg-ink/40" aria-labelledby="confirm-title" @cancel.prevent="emit('cancel')">
    <div class="p-6">
      <h2 id="confirm-title" class="text-lg font-bold">{{ title }}</h2>
      <p class="mt-2 text-sm text-ink-soft">{{ body }}</p>
      <div class="mt-5 flex justify-end gap-2">
        <button type="button" data-keep autofocus class="min-h-11 rounded-md bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="emit('cancel')">{{ keepText }}</button>
        <button type="button" data-confirm class="min-h-11 rounded-md border border-danger px-4 text-sm font-semibold text-danger hover:bg-danger-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger" @click="emit('confirm')">{{ confirmText }}</button>
      </div>
    </div>
  </dialog>
</template>
