<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    label: string
    value: number | string
    overrideValue: number | null | undefined
    min?: number
    max?: number
    suffix?: string
    compact?: boolean
  }>(),
  { min: -99, max: 999, suffix: '', compact: false },
)

const emit = defineEmits<{ 'update:override': [value: number | null] }>()

const isOverridden = computed(() => props.overrideValue !== null && props.overrideValue !== undefined)

function onInput(event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  if (raw === '') {
    emit('update:override', null)
    return
  }
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) return
  emit(
    'update:override',
    Math.min(props.max, Math.max(props.min, Math.round(parsed))),
  )
}

function activate(): void {
  const numeric = typeof props.value === 'number' ? props.value : Number(props.value)
  emit(
    'update:override',
    Number.isFinite(numeric) ? Math.min(props.max, Math.max(props.min, Math.round(numeric))) : 0,
  )
}
</script>

<template>
  <div class="rounded-control border border-line bg-surface px-3 py-2">
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs font-semibold text-muted">{{ label }}</span>
      <span
        v-if="isOverridden"
        class="rounded-chip border border-warning-line bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-warning"
      >
        вручную
      </span>
    </div>
    <div v-if="isOverridden" class="mt-1.5 flex items-center gap-2">
      <input
        type="number"
        class="input"
        style="min-height: 36px; padding: 6px 8px"
        :min="min"
        :max="max"
        :value="overrideValue"
        :aria-label="`${label} (вручную)`"
        @input="onInput"
      />
      <button
        type="button"
        class="btn btn-ghost btn-sm shrink-0"
        :aria-label="`Сбросить ${label}`"
        title="Сбросить ручное значение"
        @click="emit('update:override', null)"
      >
        ↺
      </button>
    </div>
    <div v-else class="mt-1 flex items-center justify-between gap-2">
      <span class="text-xl font-semibold tabular-nums">
        {{ value }}{{ suffix }}
      </span>
      <button type="button" class="btn btn-ghost btn-sm" @click="activate">
        Изменить
      </button>
    </div>
  </div>
</template>
