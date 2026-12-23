<script setup lang="ts">
import { computed } from 'vue'

import { initials } from '@/shared/validation'

const props = withDefaults(
  defineProps<{
    name: string
    size?: 'sm' | 'md' | 'lg'
  }>(),
  { size: 'md' },
)

const label = computed(() => initials(props.name))
const sizeClass = computed(() => {
  if (props.size === 'sm') return 'h-8 w-8 text-[11px]'
  if (props.size === 'lg') return 'h-14 w-14 text-lg'
  return 'h-10 w-10 text-xs'
})
</script>

<template>
  <span
    class="inline-flex shrink-0 select-none items-center justify-center rounded-full border border-accent/40 bg-accent/15 font-semibold uppercase tracking-wide text-accent"
    :class="sizeClass"
    aria-hidden="true"
  >
    {{ label }}
  </span>
</template>
