<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import AuthLayout from '@/app/layout/AuthLayout.vue'
import PasswordField from '@/components/PasswordField.vue'
import YandexMark from '@/components/YandexMark.vue'
import { ApiError, describeError } from '@/shared/api'
import { startOAuthLogin } from '@/shared/oauth'
import { sanitizeNext, validateEmail, validateLoginPassword } from '@/shared/validation'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const nextPath = computed(() => sanitizeNext(route.query.next))
const registerLocation = computed(() =>
  nextPath.value ? { name: 'register', query: { next: nextPath.value } } : { name: 'register' },
)

const expired = computed(() => route.query.expired === '1')
const deleted = computed(() => route.query.deleted === '1')
const oauthErrorMessage = computed(() => {
  const code = route.query.oauth_error
  if (typeof code !== 'string' || !code) return ''
  const map: Record<string, string> = {
    email_conflict: t('auth.oauthErrors.email_conflict'),
    cancelled: t('auth.oauthErrors.cancelled'),
    unavailable: t('auth.oauthErrors.unavailable'),
    failed: t('auth.oauthErrors.failed'),
  }
  return map[code] ?? map.failed!
})

const form = reactive({ email: '', password: '' })
const errors = reactive({ email: '', password: '' })
const formError = ref('')
const unavailable = ref(false)
const pending = ref(false)

function validateField(field: 'email' | 'password'): boolean {
  if (field === 'email') {
    errors.email = validateEmail(form.email) ?? ''
    return !errors.email
  }
  errors.password = validateLoginPassword(form.password) ?? ''
  return !errors.password
}

watch(
  () => form.email,
  () => {
    if (errors.email) validateField('email')
  },
)
watch(
  () => form.password,
  () => {
    if (errors.password) validateField('password')
  },
)

function validateAll(): boolean {
  const emailOk = validateField('email')
  const passwordOk = validateField('password')
  return emailOk && passwordOk
}

function applyServerError(error: unknown): void {
  unavailable.value = false
  if (error instanceof ApiError) {
    if (error.status === 422) {
      const fields = error.fieldErrors
      if (fields.email) errors.email = fields.email
      if (fields.password) errors.password = fields.password
      if (!fields.email && !fields.password) formError.value = error.message
      return
    }
    if (error.status === 401) {
      formError.value = error.message || t('auth.loginInvalid')
      return
    }
    formError.value = describeError(error)
    unavailable.value = error.isUnavailable
    return
  }
  formError.value = describeError(error)
}

async function performLogin(): Promise<void> {
  if (pending.value) return
  pending.value = true
  formError.value = ''
  unavailable.value = false
  try {
    await auth.login(form.email, form.password)
    if (nextPath.value) await router.replace(nextPath.value)
    else await router.replace({ name: 'characters' })
  } catch (error) {
    applyServerError(error)
  } finally {
    pending.value = false
  }
}

async function submit(): Promise<void> {
  if (pending.value) return
  formError.value = ''
  unavailable.value = false
  if (!validateAll()) return
  await performLogin()
}

function retry(): void {
  void performLogin()
}

function oauthLogin(): void {
  startOAuthLogin('yandex', nextPath.value)
}
</script>

<template>
  <AuthLayout>
    <div class="mb-5">
      <h1 class="text-2xl font-semibold tracking-tight">{{ t('auth.loginTitle') }}</h1>
      <p class="mt-1 text-sm text-muted">{{ t('auth.loginSubtitle') }}</p>
    </div>

    <div class="space-y-3">
      <p v-if="expired" class="banner banner-warning" role="status">
        {{ t('auth.sessionExpired') }}
      </p>
      <p v-if="deleted" class="banner banner-success" role="status">{{ t('auth.deleted') }}</p>
      <p v-if="oauthErrorMessage" class="banner banner-danger" role="alert">
        {{ oauthErrorMessage }}
      </p>
      <div v-if="formError" class="banner banner-danger" role="alert">
        <span class="min-w-0 flex-1">{{ formError }}</span>
        <button
          v-if="unavailable"
          type="button"
          class="btn btn-secondary btn-sm shrink-0"
          :disabled="pending"
          @click="retry"
        >
          {{ t('common.retry') }}
        </button>
      </div>

      <form class="space-y-4" novalidate @submit.prevent="submit">
        <div class="field">
          <label class="label" for="login-email">{{ t('auth.email') }}</label>
          <input
            id="login-email"
            v-model="form.email"
            class="input"
            type="email"
            inputmode="email"
            autocomplete="email"
            autocapitalize="none"
            spellcheck="false"
            :placeholder="t('auth.emailPlaceholder')"
            :disabled="pending"
            :aria-invalid="errors.email ? 'true' : undefined"
            :aria-describedby="errors.email ? 'login-email-error' : undefined"
            @blur="validateField('email')"
          />
          <p v-if="errors.email" id="login-email-error" class="field-error" role="alert">
            {{ errors.email }}
          </p>
        </div>

        <PasswordField
          id="login-password"
          v-model="form.password"
          :label="t('auth.password')"
          autocomplete="current-password"
          :error="errors.password"
          :disabled="pending"
          @blur="validateField('password')"
        />

        <button type="submit" class="btn btn-primary btn-block" :disabled="pending">
          <span v-if="pending" class="spinner" aria-hidden="true"></span>
          {{ pending ? t('auth.loggingIn') : t('auth.loginButton') }}
        </button>
      </form>

      <div class="divider-label">{{ t('auth.or') }}</div>

      <button type="button" class="btn btn-secondary btn-block" :disabled="pending" @click="oauthLogin">
        <YandexMark />
        <span>{{ t('auth.yandexLogin') }}</span>
      </button>

      <p class="pt-1 text-center text-sm text-muted">
        {{ t('auth.noAccount') }}
        <RouterLink class="link" :to="registerLocation">{{ t('auth.registerLink') }}</RouterLink>
      </p>
    </div>
  </AuthLayout>
</template>
