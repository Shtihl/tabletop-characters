<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import BrandLogo from '@/components/BrandLogo.vue'
import ToastHost from '@/components/ToastHost.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const { t } = useI18n()

function retry(): void {
  void auth.bootstrap(true)
}
</script>

<template>
  <template v-if="auth.status === 'ready'">
    <RouterView v-slot="{ Component }">
      <Transition name="fade" mode="out-in">
        <component :is="Component" />
      </Transition>
    </RouterView>
  </template>

  <div
    v-else-if="auth.status === 'error'"
    class="flex min-h-[100dvh] items-center justify-center px-4"
  >
    <div class="card w-full max-w-md text-center" role="alert">
      <div class="flex justify-center">
        <BrandLogo />
      </div>
      <h1 class="mt-4 text-lg font-semibold">{{ t('bootstrap.errorTitle') }}</h1>
      <p class="mt-2 break-words text-sm text-muted">
        {{ auth.bootstrapError || t('bootstrap.errorText') }}
      </p>
      <button type="button" class="btn btn-primary mt-5 w-full" @click="retry">
        {{ t('common.retry') }}
      </button>
    </div>
  </div>

  <div
    v-else
    class="flex min-h-[100dvh] flex-col items-center justify-center gap-3 px-4 text-center"
    aria-live="polite"
  >
    <span class="spinner text-accent" style="width: 28px; height: 28px" aria-hidden="true"></span>
    <p class="text-sm text-muted">{{ t('bootstrap.loading') }}</p>
  </div>

  <ToastHost />
</template>
