<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseDialog from '@/components/BaseDialog.vue'
import { ApiError, describeError } from '@/shared/api'
import { RULESET_CODES, rulesetLabelKey } from '@/shared/characters'
import type { CharacterDetail, RulesetCode } from '@/shared/types'
import { validateCharacterName } from '@/shared/validation'
import { useAuthStore } from '@/stores/auth'
import { useCharactersStore } from '@/stores/characters'

const props = defineProps<{ initialRuleset?: RulesetCode | null }>()
const emit = defineEmits<{
  close: []
  created: [character: CharacterDetail]
  wizard: [ruleset: RulesetCode]
}>()

const { t } = useI18n()
const auth = useAuthStore()
const characters = useCharactersStore()

const step = ref<'ruleset' | 'name'>('ruleset')
const selected = ref<RulesetCode>(
  props.initialRuleset ?? auth.settings?.default_ruleset ?? 'dnd5e-2024',
)
const name = ref('')
const nameInput = ref<HTMLInputElement | null>(null)
const nameError = ref('')
const formError = ref('')
const submitting = ref(false)

const title = computed(() =>
  step.value === 'ruleset'
    ? t('characters.createDialog.title')
    : t('characters.createDialog.nameTitle', { ruleset: t(rulesetLabelKey(selected.value)) }),
)
const subtitle = computed(() =>
  step.value === 'ruleset' ? t('characters.createDialog.subtitle') : '',
)

function close(): void {
  if (submitting.value) return
  emit('close')
}

function goToName(): void {
  step.value = 'name'
  formError.value = ''
  nameError.value = ''
  void nextTick(() => nameInput.value?.focus())
}

function goBack(): void {
  if (submitting.value) return
  step.value = 'ruleset'
  nameError.value = ''
  formError.value = ''
}

function submit(): void {
  if (submitting.value) return
  const validationError = validateCharacterName(name.value)
  if (validationError) {
    nameError.value = validationError
    nameInput.value?.focus()
    return
  }
  nameError.value = ''
  formError.value = ''
  submitting.value = true
  void (async () => {
    try {
      const detail = await characters.createCharacter(selected.value, name.value)
      emit('created', detail)
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fieldErrors.name) {
          nameError.value = error.fieldErrors.name
        } else {
          formError.value =
            error.status === 409
              ? error.message || t('characters.createDialog.limit')
              : describeError(error)
        }
      } else {
        formError.value = describeError(error) || t('characters.createDialog.failed')
      }
    } finally {
      submitting.value = false
    }
  })()
}
</script>

<template>
  <BaseDialog :open="true" :title="title" :subtitle="subtitle" @close="close">
    <form v-if="step === 'ruleset'" id="create-character-form" @submit.prevent="goToName">
      <fieldset>
        <legend class="sr-only">{{ t('characters.createDialog.systemLabel') }}</legend>
        <div class="flex flex-col gap-2">
          <label
            v-for="code in RULESET_CODES"
            :key="code"
            class="flex cursor-pointer items-start gap-3 rounded-control border p-3 transition-colors"
            :class="
              selected === code
                ? 'border-accent bg-raised'
                : 'border-line bg-surface hover:border-line-strong'
            "
          >
            <input
              v-model="selected"
              type="radio"
              name="ruleset"
              class="radio mt-0.5"
              :value="code"
            />
            <span class="min-w-0">
              <span class="block text-sm font-semibold">{{ t(rulesetLabelKey(code)) }}</span>
              <span class="mt-0.5 block text-xs text-muted">
                {{ t(`characters.rulesetDescriptions.${code}`) }}
              </span>
            </span>
          </label>
        </div>
      </fieldset>
    </form>

    <form v-else id="create-character-form" class="space-y-3" @submit.prevent="submit">
      <div v-if="formError" class="banner banner-danger" role="alert">
        <span class="min-w-0 flex-1">{{ formError }}</span>
      </div>
      <div class="field">
        <label class="label" for="new-character-name">
          {{ t('characters.createDialog.nameLabel') }}
          <span class="text-danger" aria-hidden="true">*</span>
        </label>
        <input
          id="new-character-name"
          ref="nameInput"
          v-model="name"
          type="text"
          class="input"
          maxlength="100"
          autocomplete="off"
          :placeholder="t('characters.createDialog.namePlaceholder')"
          :disabled="submitting"
          :aria-invalid="nameError ? 'true' : undefined"
          :aria-describedby="nameError ? 'new-character-name-error' : undefined"
          @input="nameError = ''"
        />
        <p
          v-if="nameError"
          id="new-character-name-error"
          class="field-error"
          role="alert"
        >
          {{ nameError }}
        </p>
      </div>
    </form>

    <template #footer>
      <div v-if="step === 'ruleset'" class="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <button type="button" class="btn btn-primary w-full sm:w-auto" @click="emit('wizard', selected)">
          {{ t('characters.createDialog.wizard') }}
        </button>
        <button
          type="button"
          class="btn btn-secondary w-full sm:w-auto"
          @click="goToName"
        >
          {{ t('characters.createDialog.emptySheet') }}
        </button>
      </div>
      <div v-else class="flex items-center justify-between gap-2">
        <button
          type="button"
          class="btn btn-secondary"
          :disabled="submitting"
          @click="goBack"
        >
          {{ t('characters.createDialog.back') }}
        </button>
        <button
          type="button"
          class="btn btn-primary"
          :disabled="submitting"
          @click="submit"
        >
          <span v-if="submitting" class="spinner" aria-hidden="true"></span>
          <span>
            {{ submitting ? t('characters.createDialog.submitting') : t('characters.createDialog.submit') }}
          </span>
        </button>
      </div>
    </template>
  </BaseDialog>
</template>
