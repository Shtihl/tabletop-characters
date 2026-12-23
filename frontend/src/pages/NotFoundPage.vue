<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import BrandLogo from '@/components/BrandLogo.vue'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuthStore()
const homeTarget = computed(() =>
  auth.isAuthenticated ? { name: 'characters' } : { name: 'login' },
)
</script>

<template>
  <div class="flex min-h-[100dvh] flex-col items-center justify-center px-4 text-center">
    <BrandLogo />
    <p class="mt-6 text-4xl font-semibold tracking-tight text-accent">404</p>
    <h1 class="mt-2 text-2xl font-semibold">{{ t('notFound.title') }}</h1>
    <p class="mt-2 max-w-sm text-sm text-muted">{{ t('notFound.text') }}</p>
    <RouterLink class="btn btn-primary mt-6" :to="homeTarget">{{ t('notFound.home') }}</RouterLink>
  </div>
</template>
