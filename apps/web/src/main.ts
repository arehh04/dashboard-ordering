import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import { setUnauthorizedHandler } from './services/http';
import { useAuthStore } from './stores/auth';
import './style.css';

const app = createApp(App);
const pinia = createPinia();
app.use(pinia).use(router);

// A 401 anywhere means the (in-memory) session is gone: clear it and send the user to sign in.
setUnauthorizedHandler(() => {
  useAuthStore().logout();
  void router.push({ name: 'login' });
});

app.mount('#app');
