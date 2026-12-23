<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import AuthLayout from '@/app/layout/AuthLayout.vue'
import { ApiError, describeError } from '@/shared/api'
import { consumeOAuthNext, startOAuthLogin } from '@/shared/oauth'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const state = ref<'loading' | 'error'>('loading')
const errorText = ref('')

async function complete(): Promise<void> {
  if (route.query.status !== 'ok') {
    state.value = 'error'
    errorText.value = t('auth.callbackErrorText')
    return
  }
  state.value = 'loading'
  errorText.value = ''
  try {
    await auth.refreshMe()
    const next = consumeOAuthNext() ?? '/'
    await router.replace(next)
  } catch (error) {
    state.value = 'error'
    errorText.value =
      error instanceof ApiError && error.status === 401
        ? t('auth.callbackErrorText')
        : describeError(error)
  }
}

onMounted(() => {
  void complete()
})

function retryOAuth(): void {
  startOAuthLogin()
}

function loginByEmail(): void {
  void router.replace({ name: 'login' })
}
</script>

<template>
  <AuthLayout>
    <div v-if="state === 'loading'" class="flex flex-col items-center py-6 text-center" aria-live="polite">
      <span class="spinner text-accent" style="width: 26px; height: 26px" aria-hidden="true"></span>
      <h1 class="mt-4 text-lg font-semibold">{{ t('auth.callbackTitle') }}</h1>
    </div>

    <div v-else class="space-y-4 py-2">
      <div class="banner banner-danger" role="alert">{{ t('auth.callbackErrorTitle') }}</div>
      <p class="text-sm text-muted">{{ errorText || t('auth.callbackErrorText') }}</p>
      <div class="flex flex-col gap-2">
        <button type="button" class="btn btn-primary btn-block" @click="retryOAuth">
          {{ t('auth.callbackRetry') }}
        </button>
        <button type="button" class="btn btn-secondary btn-block" @click="loginByEmail">
          {{ t('auth.callbackEmail') }}
        </button>
      </div>
    </div>
  </AuthLayout>
</template>
