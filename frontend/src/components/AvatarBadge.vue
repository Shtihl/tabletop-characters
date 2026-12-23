<script setup lang="ts">
import { computed } from 'vue'

import { initials } from '@/shared/validation'

const props = withDefaults(
  defineProps<{
    name: string
    size?: 'sm' | 'md' | 'lg'
    color?: string | null
  }>(),
  { size: 'md', color: null },
)

const label = computed(() => initials(props.name))
const sizeClass = computed(() => {
  if (props.size === 'sm') return 'h-8 w-8 text-[11px]'
  if (props.size === 'lg') return 'h-14 w-14 text-lg'
  return 'h-10 w-10 text-xs'
})
const colorStyle = computed(() =>
  props.color
    ? { backgroundColor: props.color, borderColor: props.color, color: '#ffffff' }
    : undefined,
)
</script>

<template>
  <span
    class="inline-flex shrink-0 select-none items-center justify-center rounded-full border font-semibold uppercase tracking-wide"
    :class="[
      sizeClass,
      color ? '' : 'border-accent/40 bg-accent/15 text-accent',
    ]"
    :style="colorStyle"
    aria-hidden="true"
  >
    {{ label }}
  </span>
</template>
