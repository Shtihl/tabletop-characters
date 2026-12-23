<script setup lang="ts">
import { useI18n } from 'vue-i18n'

withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
const { t } = useI18n()
</script>

<template>
  <span class="inline-flex items-center gap-2.5 text-ink">
    <span
      class="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/50 bg-accent/15 text-xs font-bold tracking-wider text-accent"
      aria-hidden="true"
    >
      {{ t('app.short') }}
    </span>
    <span v-if="!compact" class="text-sm font-semibold tracking-wide sm:text-base">
      {{ t('app.name') }}
    </span>
  </span>
</template>
