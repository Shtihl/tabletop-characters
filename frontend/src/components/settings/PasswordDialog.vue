<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseDialog from '@/components/BaseDialog.vue'
import PasswordField from '@/components/PasswordField.vue'
import { ApiError, describeError } from '@/shared/api'
import { validatePassword } from '@/shared/validation'
import { useAuthStore } from '@/stores/auth'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{ mode: 'change' | 'set' }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const auth = useAuthStore()
const ui = useUiStore()

const form = reactive({ current: '', password: '', repeat: '' })
const errors = reactive({ current: '', password: '', repeat: '' })
const formError = ref('')
const pending = ref(false)

const isChange = computed(() => props.mode === 'change')
const title = computed(() =>
  isChange.value ? t('settings.passwordDialog.changeTitle') : t('settings.passwordDialog.setTitle'),
)

function validateCurrent(): boolean {
  if (!isChange.value) return true
  errors.current = form.current ? '' : t('settings.passwordDialog.currentRequired')
  return !errors.current
}

function validateNew(): boolean {
  errors.password = validatePassword(form.password) ?? ''
  return !errors.password
}

function validateRepeat(): boolean {
  if (!form.repeat) errors.repeat = t('auth.validation.passwordRequired')
  else if (form.repeat !== form.password) errors.repeat = t('settings.passwordDialog.mismatch')
  else errors.repeat = ''
  return !errors.repeat
}

watch(
  () => form.current,
  () => {
    if (errors.current) validateCurrent()
  },
)
watch(
  () => form.password,
  () => {
    if (errors.password) validateNew()
    if (errors.repeat && form.repeat) validateRepeat()
  },
)
watch(
  () => form.repeat,
  () => {
    if (errors.repeat) validateRepeat()
  },
)

function validateAll(): boolean {
  const currentOk = validateCurrent()
  const newOk = validateNew()
  const repeatOk = validateRepeat()
  return currentOk && newOk && repeatOk
}

async function submit(): Promise<void> {
  if (pending.value) return
  formError.value = ''
  if (!validateAll()) return
  pending.value = true
  try {
    if (isChange.value) await auth.changePassword(form.current, form.password)
    else await auth.setPassword(form.password)
    ui.success(
      isChange.value ? t('settings.passwordDialog.changed') : t('settings.passwordDialog.set'),
    )
    emit('close')
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      const fields = error.fieldErrors
      if (fields.current_password) {
        errors.current = fields.current_password
        return
      }
      if (fields.new_password) {
        errors.password = fields.new_password
        return
      }
      formError.value = error.message
      return
    }
    if (error instanceof ApiError && error.status === 409) {
      formError.value = error.message
      return
    }
    formError.value = describeError(error)
  } finally {
    pending.value = false
  }
}

function close(): void {
  if (!pending.value) emit('close')
}
</script>

<template>
  <BaseDialog :open="true" :title="title" @close="close">
    <form id="password-dialog-form" class="space-y-4" novalidate @submit.prevent="submit">
      <p v-if="!isChange" class="text-sm text-muted">{{ t('settings.passwordDialog.setHint') }}</p>
      <div v-if="formError" class="banner banner-danger" role="alert">{{ formError }}</div>

      <PasswordField
        v-if="isChange"
        id="password-dialog-current"
        v-model="form.current"
        :label="t('settings.passwordDialog.current')"
        autocomplete="current-password"
        :error="errors.current"
        :disabled="pending"
        @blur="validateCurrent"
      />

      <PasswordField
        id="password-dialog-new"
        v-model="form.password"
        :label="t('settings.passwordDialog.new')"
        :hint="t('settings.passwordDialog.newHint')"
        autocomplete="new-password"
        :error="errors.password"
        :disabled="pending"
        @blur="validateNew"
      />

      <PasswordField
        id="password-dialog-repeat"
        v-model="form.repeat"
        :label="t('settings.passwordDialog.repeat')"
        autocomplete="new-password"
        :error="errors.repeat"
        :disabled="pending"
        @blur="validateRepeat"
      />

      <p class="text-xs text-muted">{{ t('settings.passwordDialog.otherDevices') }}</p>
    </form>

    <template #footer>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" class="btn btn-ghost" :disabled="pending" @click="close">
          {{ t('common.cancel') }}
        </button>
        <button type="submit" form="password-dialog-form" class="btn btn-primary" :disabled="pending">
          <span v-if="pending" class="spinner" aria-hidden="true"></span>
          {{
            pending
              ? t('settings.passwordDialog.submitting')
              : isChange
                ? t('settings.passwordDialog.submitChange')
                : t('settings.passwordDialog.submitSet')
          }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>
