import { createPinia } from 'pinia'
import { createApp } from 'vue'

import { router } from '@/app/router'
import { i18n } from '@/i18n'
import { setUnauthorizedHandler } from '@/shared/api'
import { initTheme } from '@/shared/theme'
import { useAuthStore } from '@/stores/auth'
import App from './App.vue'
import './style.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(i18n)
app.use(router)

initTheme()

const auth = useAuthStore(pinia)

setUnauthorizedHandler(() => {
  const current = router.currentRoute.value
  const wasAuthenticated = auth.isAuthenticated
  void auth.handleSessionExpired()
  if (!wasAuthenticated && !current.meta.requiresAuth) return
  if (current.name === 'login' || current.name === 'register') return

  const query: Record<string, string> = { expired: '1' }
  if (current.meta.requiresAuth && current.fullPath && current.fullPath !== '/') {
    query.next = current.fullPath
  }
  void router.replace({ name: 'login', query })
})

void auth.bootstrap()
app.mount('#app')
