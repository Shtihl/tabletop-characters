<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import BaseDialog from '@/components/BaseDialog.vue'
import PasswordField from '@/components/PasswordField.vue'
import { ApiError, describeError } from '@/shared/api'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const auth = useAuthStore()
const ui = useUiStore()
const router = useRouter()

const confirmed = ref(false)
const password = ref('')
const passwordError = ref('')
const dialogError = ref('')
const pending = ref(false)

const needsPassword = computed(() => auth.hasPassword)
const canSubmit = computed(
  () => confirmed.value && (!needsPassword.value || password.value.length > 0) && !pending.value,
)

async function submit(): Promise<void> {
  if (!canSubmit.value) return
  passwordError.value = ''
  dialogError.value = ''
  pending.value = true
  try {
    await auth.deleteAccount(needsPassword.value ? password.value : undefined)
    ui.success(t('auth.deleted'))
    await router.replace({ name: 'login' })
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      if (error.fieldErrors.password) {
        passwordError.value = error.fieldErrors.password || t('settings.deleteDialog.invalidPassword')
      } else {
        dialogError.value = error.message
      }
      return
    }
    dialogError.value =
      error instanceof ApiError && error.isUnavailable
        ? describeError(error)
        : t('settings.deleteDialog.failed')
  } finally {
    pending.value = false
  }
}

function close(): void {
  if (!pending.value) emit('close')
}
</script>

<template>
  <BaseDialog
    :open="true"
    :title="t('settings.deleteDialog.title')"
    :subtitle="t('settings.deleteDialog.text')"
    size="sm"
    @close="close"
  >
    <form id="delete-account-form" class="space-y-4" novalidate @submit.prevent="submit">
      <div v-if="dialogError" class="banner banner-danger" role="alert">{{ dialogError }}</div>

      <PasswordField
        v-if="needsPassword"
        id="delete-account-password"
        v-model="password"
        :label="t('settings.deleteDialog.password')"
        autocomplete="current-password"
        :error="passwordError"
        :disabled="pending"
        @blur="passwordError = ''"
      />
      <p v-else class="text-sm text-muted">{{ t('settings.deleteDialog.oauthNote') }}</p>

      <label class="flex cursor-pointer items-start gap-2.5 text-sm leading-snug text-ink">
        <input v-model="confirmed" type="checkbox" class="checkbox mt-0.5" :disabled="pending" />
        <span>{{ t('settings.deleteDialog.checkbox') }}</span>
      </label>
    </form>

    <template #footer>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" class="btn btn-ghost" :disabled="pending" @click="close">
          {{ t('common.cancel') }}
        </button>
        <button
          type="submit"
          form="delete-account-form"
          class="btn btn-danger-solid"
          :disabled="!canSubmit"
        >
          <span v-if="pending" class="spinner" aria-hidden="true"></span>
          {{ pending ? t('settings.deleteDialog.submitting') : t('settings.deleteDialog.submit') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>
