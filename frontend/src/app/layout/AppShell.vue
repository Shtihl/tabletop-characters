<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

withDefaults(defineProps<{ wide?: boolean }>(), { wide: false })

import AvatarBadge from '@/components/AvatarBadge.vue'
import BrandLogo from '@/components/BrandLogo.vue'
import { describeError } from '@/shared/api'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const { t } = useI18n()
const auth = useAuthStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()

const menuOpen = ref(false)
const menuRoot = ref<HTMLElement | null>(null)
const logoutPending = ref(false)
const logoutError = ref('')

function toggleMenu(): void {
  menuOpen.value = !menuOpen.value
}

function closeMenu(): void {
  menuOpen.value = false
}

function onDocumentClick(event: MouseEvent): void {
  if (!menuOpen.value) return
  const root = menuRoot.value
  if (root && event.target instanceof Node && !root.contains(event.target)) {
    menuOpen.value = false
  }
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') menuOpen.value = false
}

watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false
  },
)

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
})

async function logout(): Promise<void> {
  if (logoutPending.value) return
  logoutError.value = ''
  logoutPending.value = true
  try {
    await auth.logout()
    menuOpen.value = false
    ui.success(t('auth.logoutSuccess'))
    await router.replace({ name: 'login' })
  } catch (error) {
    logoutError.value = describeError(error) || t('nav.logoutFailed')
  } finally {
    logoutPending.value = false
  }
}
</script>

<template>
  <div class="flex min-h-[100dvh] flex-col">
    <header class="sticky top-0 z-30 border-b border-line bg-surface/85 backdrop-blur">
      <div
        class="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:h-14 sm:flex-nowrap sm:py-0"
      >
        <RouterLink
          :to="{ name: 'characters' }"
          class="shrink-0 rounded-lg"
          aria-label="Tabletop Characters"
        >
          <BrandLogo />
        </RouterLink>

        <nav
          class="order-3 flex w-full items-center gap-1 sm:order-2 sm:ml-2 sm:w-auto"
          :aria-label="t('nav.mainNav')"
        >
          <RouterLink class="nav-link" :to="{ name: 'characters' }">
            {{ t('nav.characters') }}
          </RouterLink>
          <RouterLink class="nav-link" :to="{ name: 'settings' }">
            {{ t('nav.settings') }}
          </RouterLink>
        </nav>

        <div ref="menuRoot" class="relative order-2 ml-auto sm:order-3">
          <button
            type="button"
            class="btn btn-ghost"
            style="padding: 6px 8px"
            :aria-expanded="menuOpen"
            aria-haspopup="menu"
            :aria-label="t('nav.menuLabel')"
            @click="toggleMenu"
          >
            <AvatarBadge :name="auth.displayName" size="sm" />
            <span class="hidden max-w-[140px] truncate text-sm font-medium text-ink min-[380px]:inline">
              {{ auth.displayName }}
            </span>
            <svg
              aria-hidden="true"
              viewBox="0 0 12 8"
              width="10"
              height="7"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              :class="['transition-transform', menuOpen ? 'rotate-180' : '']"
            >
              <path d="M1 1.5L6 6.5l5-5" />
            </svg>
          </button>

          <Transition name="fade">
            <div
              v-if="menuOpen"
              role="menu"
              class="absolute right-0 z-40 mt-2 w-60 overflow-hidden rounded-card border border-line bg-surface p-1.5 shadow-xl"
            >
              <div class="border-b border-line px-3 py-2">
                <p class="truncate text-sm font-semibold text-ink">{{ auth.displayName }}</p>
                <p class="truncate text-xs text-muted">
                  {{ auth.user?.email ?? t('settings.emailMissing') }}
                </p>
              </div>
              <RouterLink
                :to="{ name: 'settings' }"
                role="menuitem"
                class="menu-item"
                @click="closeMenu"
              >
                {{ t('nav.profile') }}
              </RouterLink>
              <button
                type="button"
                role="menuitem"
                class="menu-item"
                :disabled="logoutPending"
                @click="logout"
              >
                <span v-if="logoutPending" class="spinner" aria-hidden="true"></span>
                <span>{{ logoutPending ? t('nav.loggingOut') : t('nav.logout') }}</span>
              </button>
            </div>
          </Transition>
        </div>
      </div>

      <div v-if="logoutError" class="mx-auto w-full max-w-5xl px-4 pb-3">
        <div class="banner banner-danger" role="alert">
          <span class="min-w-0 flex-1">{{ logoutError }}</span>
          <button
            type="button"
            class="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold"
            :aria-label="t('common.close')"
            @click="logoutError = ''"
          >
            ✕
          </button>
        </div>
      </div>
    </header>

    <main
      class="mx-auto w-full flex-1 px-4 py-5 sm:px-6 sm:py-7"
      :class="wide ? 'max-w-7xl' : 'max-w-5xl'"
    >
      <slot />
    </main>
  </div>
</template>
