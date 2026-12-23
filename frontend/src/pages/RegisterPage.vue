<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

import AuthLayout from '@/app/layout/AuthLayout.vue'
import PasswordField from '@/components/PasswordField.vue'
import YandexMark from '@/components/YandexMark.vue'
import { ApiError, describeError } from '@/shared/api'
import { startOAuthLogin } from '@/shared/oauth'
import {
  validateDisplayName,
  validateEmail,
  validatePassword,
  sanitizeNext,
} from '@/shared/validation'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const nextPath = computed(() => sanitizeNext(route.query.next))
const loginLocation = computed(() =>
  nextPath.value ? { name: 'login', query: { next: nextPath.value } } : { name: 'login' },
)

const form = reactive({ displayName: '', email: '', password: '' })
const errors = reactive({ displayName: '', email: '', password: '' })
const formError = ref('')
const unavailable = ref(false)
const pending = ref(false)

function validateField(field: 'displayName' | 'email' | 'password'): boolean {
  if (field === 'displayName') {
    errors.displayName = validateDisplayName(form.displayName) ?? ''
    return !errors.displayName
  }
  if (field === 'email') {
    errors.email = validateEmail(form.email) ?? ''
    return !errors.email
  }
  errors.password = validatePassword(form.password) ?? ''
  return !errors.password
}

watch(
  () => form.displayName,
  () => {
    if (errors.displayName) validateField('displayName')
  },
)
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
  const nameOk = validateField('displayName')
  const emailOk = validateField('email')
  const passwordOk = validateField('password')
  return nameOk && emailOk && passwordOk
}

function applyServerError(error: unknown): void {
  unavailable.value = false
  if (error instanceof ApiError) {
    if (error.status === 409) {
      formError.value = t('auth.emailTaken')
      return
    }
    if (error.status === 422) {
      const fields = error.fieldErrors
      if (fields.display_name) errors.displayName = fields.display_name
      if (fields.email) errors.email = fields.email
      if (fields.password) errors.password = fields.password
      if (!fields.display_name && !fields.email && !fields.password) {
        formError.value = error.message
      }
      return
    }
    formError.value = describeError(error)
    unavailable.value = error.isUnavailable
    return
  }
  formError.value = describeError(error)
}

async function performRegister(): Promise<void> {
  if (pending.value) return
  pending.value = true
  formError.value = ''
  unavailable.value = false
  try {
    await auth.register(form.displayName, form.email, form.password)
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
  await performRegister()
}

function retry(): void {
  void performRegister()
}

function oauthRegister(): void {
  startOAuthLogin('yandex', nextPath.value)
}
</script>

<template>
  <AuthLayout>
    <div class="mb-5">
      <h1 class="text-2xl font-semibold tracking-tight">{{ t('auth.registerTitle') }}</h1>
      <p class="mt-1 text-sm text-muted">{{ t('auth.registerSubtitle') }}</p>
    </div>

    <div class="space-y-3">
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
          <label class="label" for="register-name">{{ t('auth.displayName') }}</label>
          <input
            id="register-name"
            v-model="form.displayName"
            class="input"
            type="text"
            autocomplete="name"
            :placeholder="t('auth.displayNamePlaceholder')"
            :disabled="pending"
            :aria-invalid="errors.displayName ? 'true' : undefined"
            :aria-describedby="errors.displayName ? 'register-name-error' : undefined"
            @blur="validateField('displayName')"
          />
          <p v-if="errors.displayName" id="register-name-error" class="field-error" role="alert">
            {{ errors.displayName }}
          </p>
        </div>

        <div class="field">
          <label class="label" for="register-email">{{ t('auth.email') }}</label>
          <input
            id="register-email"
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
            :aria-describedby="errors.email ? 'register-email-error' : undefined"
            @blur="validateField('email')"
          />
          <p v-if="errors.email" id="register-email-error" class="field-error" role="alert">
            {{ errors.email }}
          </p>
        </div>

        <PasswordField
          id="register-password"
          v-model="form.password"
          :label="t('auth.password')"
          :hint="t('auth.passwordHint')"
          autocomplete="new-password"
          :placeholder="t('auth.passwordPlaceholder')"
          :error="errors.password"
          :disabled="pending"
          @blur="validateField('password')"
        />

        <button type="submit" class="btn btn-primary btn-block" :disabled="pending">
          <span v-if="pending" class="spinner" aria-hidden="true"></span>
          {{ pending ? t('auth.registering') : t('auth.registerButton') }}
        </button>
      </form>

      <div class="divider-label">{{ t('auth.or') }}</div>

      <button
        type="button"
        class="btn btn-secondary btn-block"
        :disabled="pending"
        @click="oauthRegister"
      >
        <YandexMark />
        <span>{{ t('auth.yandexRegister') }}</span>
      </button>

      <p class="pt-1 text-center text-sm text-muted">
        {{ t('auth.haveAccount') }}
        <RouterLink class="link" :to="loginLocation">{{ t('auth.loginLink') }}</RouterLink>
      </p>
    </div>
  </AuthLayout>
</template>
