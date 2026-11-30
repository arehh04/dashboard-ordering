import type { LoginResponse } from '@dashboard/contracts';
import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { api } from '../services/api';
import { setToken } from '../services/http';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<LoginResponse['user'] | null>(null);
  const isAuthenticated = computed(() => user.value !== null);
  /** UI convenience only. The server enforces permissions regardless. */
  const canEdit = computed(() => user.value?.role === 'manager');

  async function login(email: string, password: string) {
    const res = await api.login(email, password);
    setToken(res.accessToken);
    user.value = res.user;
  }

  function logout() {
    setToken(null);
    user.value = null;
  }

  return { user, isAuthenticated, canEdit, login, logout };
});
