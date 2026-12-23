<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
  defineProps<{
    id: string
    label: string
    error?: string | null
    hint?: string | null
    autocomplete?: string
    placeholder?: string
    required?: boolean
    disabled?: boolean
  }>(),
  {
    error: null,
    hint: null,
    autocomplete: 'current-password',
    placeholder: '',
    required: false,
    disabled: false,
  },
)

const model = defineModel<string>({ required: true })
const emit = defineEmits<{ blur: [] }>()
const { t } = useI18n()
const visible = ref(false)

const describedBy = computed(() => {
  const ids: string[] = []
  if (props.error) ids.push(`${props.id}-error`)
  else if (props.hint) ids.push(`${props.id}-hint`)
  return ids.length ? ids.join(' ') : undefined
})
</script>

<template>
  <div class="field">
    <label class="label" :for="id">{{ label }}</label>
    <div class="relative">
      <input
        :id="id"
        v-model="model"
        class="input"
        :style="{ paddingRight: '94px' }"
        :type="visible ? 'text' : 'password'"
        :autocomplete="autocomplete"
        :placeholder="placeholder || undefined"
        :required="required"
        :disabled="disabled"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="describedBy"
        autocapitalize="none"
        spellcheck="false"
        @blur="emit('blur')"
      />
      <button
        type="button"
        class="absolute right-1 top-1/2 -translate-y-1/2 rounded-lg px-2.5 py-2 text-xs font-semibold text-muted transition-colors hover:text-ink"
        style="min-height: 38px"
        :aria-label="visible ? t('common.hidePassword') : t('common.showPassword')"
        :aria-pressed="visible"
        :disabled="disabled"
        @click="visible = !visible"
      >
        {{ visible ? t('common.hide') : t('common.show') }}
      </button>
    </div>
    <p v-if="error" :id="`${id}-error`" class="field-error" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="`${id}-hint`" class="field-hint">{{ hint }}</p>
  </div>
</template>
