<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import AppShell from '@/app/layout/AppShell.vue'
import AvatarBadge from '@/components/AvatarBadge.vue'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuthStore()
</script>

<template>
  <AppShell>
    <div class="space-y-5">
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
            {{ t('characters.profileBadge') }}
          </p>
          <h1 class="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {{ t('characters.title') }}
          </h1>
          <p class="mt-1 text-sm text-muted">
            {{ t('characters.greeting', { name: auth.displayName }) }}
          </p>
        </div>
        <RouterLink class="btn btn-secondary btn-sm" :to="{ name: 'settings' }">
          {{ t('characters.goSettings') }}
        </RouterLink>
      </header>

      <section class="card flex flex-col items-center px-5 py-10 text-center sm:py-14">
        <AvatarBadge :name="auth.displayName" size="lg" />
        <h2 class="mt-4 text-lg font-semibold">{{ t('characters.placeholderTitle') }}</h2>
        <p class="mt-2 max-w-md text-sm leading-relaxed text-muted">
          {{ t('characters.placeholderText') }}
        </p>
        <div class="mt-5 flex flex-wrap justify-center gap-2">
          <RouterLink class="btn btn-primary" :to="{ name: 'settings' }">
            {{ t('characters.goSettings') }}
          </RouterLink>
          <RouterLink class="btn btn-ghost" :to="{ name: 'about' }">
            {{ t('footer.about') }}
          </RouterLink>
        </div>
        <p class="mt-5 text-xs text-subtle">{{ t('characters.cardHint') }}</p>
      </section>
    </div>
  </AppShell>
</template>
