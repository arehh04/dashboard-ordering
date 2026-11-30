<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { ApiError } from '../../services/http';
import { useAuthStore } from '../../stores/auth';

const auth = useAuthStore();
const router = useRouter();
const email = ref('');
const password = ref('');
const error = ref<string | null>(null);
const busy = ref(false);

async function submit() {
  error.value = null;
  busy.value = true;
  try {
    await auth.login(email.value, password.value);
    await router.push({ name: 'orders' });
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : 'Could not sign in. Please try again.';
    password.value = '';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="mx-auto mt-16 max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
    <h1 class="text-xl font-semibold">Sign in</h1>
    <p class="mt-1 text-sm text-slate-600">Production Order Dashboard</p>
    <form class="mt-6 space-y-4" @submit.prevent="submit">
      <div>
        <label for="login-email" class="block text-sm font-medium">Email</label>
        <input id="login-email" v-model="email" type="email" autocomplete="username" required class="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600" />
      </div>
      <div>
        <label for="login-password" class="block text-sm font-medium">Password</label>
        <input id="login-password" v-model="password" type="password" autocomplete="current-password" required class="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600" />
      </div>
      <p v-if="error" role="alert" class="rounded-md bg-rose-50 p-3 text-sm text-rose-800">{{ error }}</p>
      <button type="submit" :disabled="busy" class="w-full rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60">
        {{ busy ? 'Signing in…' : 'Sign in' }}
      </button>
    </form>
    <p class="mt-4 text-xs text-slate-500">Demo accounts: manager@acme.test (can edit) or viewer@acme.test (read-only). Password: <code>Passw0rd!demo</code></p>
  </div>
</template>
