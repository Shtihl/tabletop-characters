<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    subtitle?: string
    size?: 'sm' | 'md' | 'lg'
  }>(),
  { size: 'md', subtitle: '' },
)

const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const panel = ref<HTMLElement | null>(null)
const titleId = useId()
let previousFocus: HTMLElement | null = null

function focusableElements(): HTMLElement[] {
  const root = panel.value
  if (!root) return []
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => element.offsetParent !== null)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key !== 'Tab') return
  const items = focusableElements()
  const root = panel.value
  if (items.length === 0) {
    event.preventDefault()
    root?.focus()
    return
  }
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  const inside = root ? root.contains(active) : false
  if (event.shiftKey) {
    if (!inside || active === first) {
      event.preventDefault()
      last?.focus()
    }
  } else if (!inside || active === last) {
    event.preventDefault()
    first?.focus()
  }
}

function onScrimClick(event: MouseEvent): void {
  if (event.target === event.currentTarget) emit('close')
}

function bind(): void {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  document.addEventListener('keydown', onKeydown)
  document.body.style.overflow = 'hidden'
  void nextTick(() => {
    const items = focusableElements()
    const target = items[0] ?? panel.value
    target?.focus()
  })
}

function unbind(): void {
  document.removeEventListener('keydown', onKeydown)
  document.body.style.overflow = ''
  previousFocus?.focus?.()
  previousFocus = null
}

onMounted(() => {
  if (props.open) bind()
})

onBeforeUnmount(unbind)
</script>

<template>
  <Teleport to="body">
    <Transition name="dialog" appear>
      <div
        v-if="open"
        class="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
        role="presentation"
        @mousedown="onScrimClick"
      >
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          tabindex="-1"
          class="dialog-panel flex max-h-[92dvh] w-full flex-col overflow-hidden border border-line bg-surface text-ink shadow-2xl rounded-t-2xl sm:rounded-card"
          :class="size === 'sm' ? 'max-w-sm' : size === 'lg' ? 'max-w-[720px]' : 'max-w-md'"
        >
          <div class="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
            <div class="min-w-0">
              <h2 :id="titleId" class="text-lg font-semibold leading-snug">{{ title }}</h2>
              <p v-if="subtitle" class="mt-1 text-sm text-muted">{{ subtitle }}</p>
            </div>
            <button
              type="button"
              class="btn btn-ghost shrink-0"
              style="min-height: 38px; padding: 6px 9px; margin: -4px -6px 0 0"
              :aria-label="t('common.close')"
              @click="emit('close')"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              >
                <path d="M5 5l10 10M15 5L5 15" />
              </svg>
            </button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
            <slot />
          </div>
          <div
            v-if="$slots.footer"
            class="border-t border-line bg-surface px-4 pt-3.5 sm:px-5"
            style="padding-bottom: max(14px, env(safe-area-inset-bottom))"
          >
            <slot name="footer" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
