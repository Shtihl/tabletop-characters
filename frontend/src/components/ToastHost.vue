<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { useUiStore } from '@/stores/ui'

const { t } = useI18n()
const ui = useUiStore()

function kindClass(kind: string): string {
  if (kind === 'error') return 'banner-danger'
  if (kind === 'info') return 'banner-info'
  return 'banner-success'
}
</script>

<template>
  <Teleport to="body">
    <div
      class="pointer-events-none fixed bottom-4 left-1/2 z-[70] flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2 sm:left-auto sm:right-4 sm:bottom-4 sm:w-80 sm:translate-x-0"
      style="padding-bottom: env(safe-area-inset-bottom)"
      aria-live="polite"
      aria-atomic="false"
    >
      <TransitionGroup name="toast" tag="div" class="flex flex-col gap-2">
        <div
          v-for="toast in ui.toasts"
          :key="toast.id"
          class="banner pointer-events-auto items-center shadow-lg"
          :class="kindClass(toast.kind)"
          :role="toast.kind === 'error' ? 'alert' : 'status'"
        >
          <span class="min-w-0 flex-1">{{ toast.message }}</span>
          <button
            v-if="toast.actionLabel && toast.onAction"
            type="button"
            class="shrink-0 rounded-md border border-current/30 px-2 py-1 text-xs font-semibold hover:bg-black/10"
            @click="ui.runAction(toast.id)"
          >
            {{ toast.actionLabel }}
          </button>
          <button
            type="button"
            class="shrink-0 rounded-md px-1.5 py-1 text-xs font-semibold opacity-75 hover:opacity-100"
            :aria-label="t('common.close')"
            @click="ui.dismiss(toast.id)"
          >
            ✕
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
