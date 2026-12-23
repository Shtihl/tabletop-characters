import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'

import { i18n } from '@/i18n'
import AboutPage from '@/pages/AboutPage.vue'
import CharactersPage from '@/pages/CharactersPage.vue'
import CharacterSheetPage from '@/pages/CharacterSheetPage.vue'
import CharacterWizardPage from '@/pages/CharacterWizardPage.vue'
import LoginPage from '@/pages/LoginPage.vue'
import NotFoundPage from '@/pages/NotFoundPage.vue'
import OAuthCallbackPage from '@/pages/OAuthCallbackPage.vue'
import PrivacyPage from '@/pages/PrivacyPage.vue'
import RegisterPage from '@/pages/RegisterPage.vue'
import SettingsPage from '@/pages/SettingsPage.vue'
import { sanitizeNext } from '@/shared/validation'
import { useAuthStore } from '@/stores/auth'

declare module 'vue-router' {
  interface RouteMeta {
    requiresAuth?: boolean
    guestOnly?: boolean
    titleKey?: string
  }
}

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'characters',
    component: CharactersPage,
    meta: { requiresAuth: true, titleKey: 'characters.title' },
  },
  {
    path: '/characters/new',
    name: 'characterWizard',
    component: CharacterWizardPage,
    meta: { requiresAuth: true, titleKey: 'wizard.title' },
  },
  {
    path: '/characters/:id',
    name: 'characterSheet',
    component: CharacterSheetPage,
    meta: { requiresAuth: true, titleKey: 'sheet.title' },
  },
  {
    path: '/settings',
    name: 'settings',
    component: SettingsPage,
    meta: { requiresAuth: true, titleKey: 'settings.title' },
  },
  {
    path: '/login',
    name: 'login',
    component: LoginPage,
    meta: { guestOnly: true, titleKey: 'auth.loginTitle' },
  },
  {
    path: '/register',
    name: 'register',
    component: RegisterPage,
    meta: { guestOnly: true, titleKey: 'auth.registerTitle' },
  },
  {
    path: '/auth/callback',
    name: 'oauthCallback',
    component: OAuthCallbackPage,
    meta: { titleKey: 'auth.callbackTitle' },
  },
  {
    path: '/about',
    name: 'about',
    component: AboutPage,
    meta: { titleKey: 'about.title' },
  },
  {
    path: '/privacy',
    name: 'privacy',
    component: PrivacyPage,
    meta: { titleKey: 'privacy.title' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'notFound',
    component: NotFoundPage,
    meta: { titleKey: 'notFound.title' },
  },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    if (to.hash) return { el: to.hash, top: 80, behavior: 'smooth' }
    return { top: 0 }
  },
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  if (auth.status === 'idle' || auth.status === 'loading') {
    await auth.bootstrap()
  }
  if (auth.status === 'error') return true

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    const query: Record<string, string> = {}
    if (to.fullPath && to.fullPath !== '/') query.next = to.fullPath
    return { name: 'login', query }
  }

  if (to.meta.guestOnly && auth.isAuthenticated) {
    const next = sanitizeNext(to.query.next)
    return next ?? { name: 'characters' }
  }

  return true
})

router.afterEach((to) => {
  const appName = i18n.global.t('app.name')
  const key = to.meta.titleKey
  const title = key ? i18n.global.t(key) : ''
  document.title = title ? `${title} — ${appName}` : appName
})
