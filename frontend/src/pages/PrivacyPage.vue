<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import PublicLayout from '@/app/layout/PublicLayout.vue'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuthStore()

const sectionIndexes = [0, 1, 2, 3, 4]
const backTarget = computed(() =>
  auth.isAuthenticated ? { name: 'characters' } : { name: 'login' },
)
</script>

<template>
  <PublicLayout>
    <article class="card space-y-6">
      <header class="border-b border-line pb-4">
        <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">{{ t('privacy.title') }}</h1>
        <p class="mt-1 text-xs text-subtle">{{ t('privacy.updated') }}</p>
      </header>

      <div class="space-y-5">
        <section v-for="index in sectionIndexes" :key="index">
          <h2 class="text-base font-semibold">{{ t(`privacy.sections.${index}.title`) }}</h2>
          <p class="mt-1.5 text-sm leading-relaxed text-muted">
            {{ t(`privacy.sections.${index}.text`) }}
          </p>
        </section>
      </div>

      <RouterLink class="link inline-block text-sm" :to="backTarget">
        {{ t('privacy.back') }}
      </RouterLink>
    </article>
  </PublicLayout>
</template>
