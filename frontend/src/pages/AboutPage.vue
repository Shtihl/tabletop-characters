<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import PublicLayout from '@/app/layout/PublicLayout.vue'
import { api, describeError } from '@/shared/api'
import type { LicensePackage, LicensesResponse } from '@/shared/types'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuthStore()

const packages = ref<LicensePackage[]>([])
const loading = ref(true)
const error = ref('')

const backTarget = computed(() =>
  auth.isAuthenticated ? { name: 'characters' } : { name: 'login' },
)

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const data = await api.get<LicensesResponse>('/meta/licenses', { skipAuthRedirect: true })
    packages.value = data.packages
  } catch (err) {
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
})
</script>

<template>
  <PublicLayout>
    <article class="space-y-5">
      <header>
        <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">{{ t('about.title') }}</h1>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
          {{ t('about.intro') }}
        </p>
      </header>

      <section id="licenses" class="card scroll-mt-24" aria-labelledby="about-licenses-title">
        <h2 id="about-licenses-title" class="text-base font-semibold">
          {{ t('about.licensesTitle') }}
        </h2>

        <div v-if="loading" class="mt-4 space-y-3" aria-busy="true">
          <div class="skeleton h-5 w-1/2"></div>
          <div class="skeleton h-4 w-full"></div>
          <div class="skeleton h-4 w-2/3"></div>
          <span class="sr-only">{{ t('about.loading') }}</span>
        </div>

        <div v-else-if="error" class="banner banner-danger mt-4" role="alert">
          <span class="min-w-0 flex-1">{{ t('about.loadError') }}</span>
          <button type="button" class="btn btn-secondary btn-sm shrink-0" @click="load">
            {{ t('common.retry') }}
          </button>
        </div>

        <p v-else-if="packages.length === 0" class="mt-3 text-sm text-muted">
          {{ t('about.empty') }}
        </p>

        <ul v-else class="mt-4 space-y-3">
          <li
            v-for="pkg in packages"
            :key="pkg.code"
            class="rounded-control border border-line bg-raised/40 p-3.5"
          >
            <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h3 class="text-sm font-semibold">{{ pkg.title }}</h3>
              <span class="text-xs text-muted">
                {{ t('about.version') }} {{ pkg.version }} · {{ pkg.license }}
              </span>
            </div>
            <p class="mt-1.5 text-xs leading-relaxed text-muted">{{ pkg.attribution }}</p>
          </li>
        </ul>
      </section>

      <div class="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <RouterLink class="link" :to="{ name: 'privacy' }">
          {{ t('about.privacyLink') }}
        </RouterLink>
        <RouterLink class="link" :to="backTarget">{{ t('about.back') }}</RouterLink>
      </div>
    </article>
  </PublicLayout>
</template>
