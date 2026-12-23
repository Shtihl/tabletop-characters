<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import AppFooter from '@/components/AppFooter.vue'
import BrandLogo from '@/components/BrandLogo.vue'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuthStore()

const brandTarget = computed(() => (auth.isAuthenticated ? { name: 'characters' } : { name: 'login' }))
</script>

<template>
  <div class="flex min-h-[100dvh] flex-col px-4 pb-8 pt-5 sm:px-6">
    <header class="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
      <RouterLink :to="brandTarget" aria-label="Tabletop Characters">
        <BrandLogo />
      </RouterLink>
      <nav class="flex items-center gap-1.5 sm:gap-2" aria-label="Навигация">
        <template v-if="auth.isAuthenticated">
          <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'characters' }">
            {{ t('common.toCharacters') }}
          </RouterLink>
        </template>
        <template v-else>
          <RouterLink class="btn btn-ghost btn-sm" :to="{ name: 'login' }">
            {{ t('common.login') }}
          </RouterLink>
          <RouterLink class="btn btn-primary btn-sm" :to="{ name: 'register' }">
            {{ t('common.register') }}
          </RouterLink>
        </template>
      </nav>
    </header>
    <main class="mx-auto mt-6 w-full max-w-3xl flex-1 sm:mt-10">
      <slot />
    </main>
    <AppFooter class="mx-auto w-full max-w-3xl" />
  </div>
</template>
