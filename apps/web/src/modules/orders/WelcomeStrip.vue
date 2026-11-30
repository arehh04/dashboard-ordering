<script setup lang="ts">
import { ref } from 'vue';

const KEY = 'dashboard.welcome.dismissed';
const read = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false; // storage blocked: just show the tips every time
  }
};
const dismissed = ref(read());

function dismiss() {
  dismissed.value = true;
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    /* ignore: the strip is hidden for this visit anyway */
  }
}
</script>

<template>
  <section v-if="!dismissed" aria-label="Quick tips" class="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-line bg-brand-tint px-4 py-3 text-sm">
    <strong>Welcome. Three things to know:</strong>
    <span><b class="mr-1 text-brand">1</b>Say it to the assistant</span>
    <span><b class="mr-1 text-brand">2</b>Drag a card to the next column</span>
    <span><b class="mr-1 text-brand">3</b>Click a card for details</span>
    <button type="button" class="ml-auto min-h-10 rounded-md border border-brand px-4 text-sm font-semibold text-brand hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" @click="dismiss">Got it</button>
  </section>
</template>
