import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '../stores/auth';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: () => import('../modules/auth/LoginPage.vue'), meta: { title: 'Sign in' } },
    { path: '/', name: 'orders', component: () => import('../modules/orders/OrdersPage.vue'), meta: { title: 'Production orders', requiresAuth: true } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

router.beforeEach((to) => {
  const auth = useAuthStore();
  if (to.meta.requiresAuth && !auth.isAuthenticated) return { name: 'login' };
  if (to.name === 'login' && auth.isAuthenticated) return { name: 'orders' };
});

// Keep the document title meaningful for screen-reader users on route change.
router.afterEach((to) => {
  document.title = `${String(to.meta.title ?? 'Orders')} · SuDu Orders`;
});
