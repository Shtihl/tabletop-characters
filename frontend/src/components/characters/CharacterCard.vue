<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'

import BaseDialog from '@/components/BaseDialog.vue'
import AvatarBadge from '@/components/AvatarBadge.vue'
import { describeError } from '@/shared/api'
import {
  characterMeta,
  formatFullDate,
  formatRelativeTime,
  rulesetShortLabelKey,
} from '@/shared/characters'
import type { CharacterListItem } from '@/shared/types'
import { validateCharacterName } from '@/shared/validation'
import { useCharactersStore } from '@/stores/characters'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{ character: CharacterListItem }>()

const { t } = useI18n()
const characters = useCharactersStore()
const ui = useUiStore()

const root = ref<HTMLElement | null>(null)
const nameInput = ref<HTMLInputElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)
const now = ref(Date.now())
let timer: number | null = null

const isDesktop = ref(true)
let media: MediaQueryList | null = null

const menuOpen = ref(false)
const editing = ref(false)
const editName = ref('')
const editError = ref('')
const renamePending = ref(false)
const confirmDelete = ref(false)
const deletePending = ref(false)
const restoring = ref(false)

const isArchived = computed(() => props.character.status === 'archived')
const meta = computed(() =>
  characterMeta(props.character, {
    level: (level) => t('characters.level', { level }),
    empty: t('characters.metaEmpty'),
  }),
)
const relativeUpdated = computed(() => formatRelativeTime(props.character.updated_at, now.value, t))
const fullUpdated = computed(() => formatFullDate(props.character.updated_at))
const rulesetShort = computed(() => t(rulesetShortLabelKey(props.character.ruleset_code)))

const menuItems = computed(() => [
  { key: 'rename', label: t('characters.card.rename') },
  { key: 'archive', label: t('characters.card.archive') },
  { key: 'delete', label: t('characters.card.delete'), danger: true },
])

function onDocumentClick(event: MouseEvent): void {
  if (!menuOpen.value) return
  const element = root.value
  if (element && event.target instanceof Node && !element.contains(event.target)) {
    menuOpen.value = false
  }
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && menuOpen.value && isDesktop.value) menuOpen.value = false
}

function updateDesktop(event?: MediaQueryListEvent): void {
  isDesktop.value = event ? event.matches : (media?.matches ?? true)
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
  timer = window.setInterval(() => {
    now.value = Date.now()
  }, 60_000)
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    media = window.matchMedia('(min-width: 768px)')
    updateDesktop()
    media.addEventListener?.('change', updateDesktop)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
  if (timer !== null) window.clearInterval(timer)
  media?.removeEventListener?.('change', updateDesktop)
})

function toggleMenu(): void {
  menuOpen.value = !menuOpen.value
}

function startRename(): void {
  menuOpen.value = false
  editName.value = props.character.name
  editError.value = ''
  editing.value = true
  void nextTick(() => {
    nameInput.value?.focus()
    nameInput.value?.select()
  })
}

function cancelRename(): void {
  if (renamePending.value) return
  editing.value = false
  editError.value = ''
}

async function submitRename(): Promise<void> {
  if (renamePending.value) return
  const error = validateCharacterName(editName.value)
  if (error) {
    editError.value = error
    nameInput.value?.focus()
    return
  }
  editError.value = ''
  renamePending.value = true
  const trimmed = editName.value.trim()
  try {
    await characters.renameCharacter(props.character.id, trimmed)
    editing.value = false
  } catch (err) {
    editing.value = false
    characters.setActionError(describeError(err) || t('characters.errors.rename'))
  } finally {
    renamePending.value = false
  }
}

async function archive(): Promise<void> {
  menuOpen.value = false
  try {
    await characters.archiveCharacter(props.character.id)
    const id = props.character.id
    ui.notifyAction(
      t('characters.toast.archived'),
      t('characters.toast.undo'),
      () => {
        void undoArchive(id)
      },
      'info',
      6000,
    )
  } catch (err) {
    characters.setActionError(describeError(err) || t('characters.errors.archive'))
  }
}

async function undoArchive(id: string): Promise<void> {
  try {
    await characters.restoreCharacter(id)
    ui.success(t('characters.toast.restored'))
  } catch (err) {
    characters.setActionError(describeError(err) || t('characters.errors.restore'))
  }
}

async function restore(): Promise<void> {
  if (restoring.value) return
  restoring.value = true
  try {
    await characters.restoreCharacter(props.character.id)
    ui.success(t('characters.toast.restored'))
  } catch (err) {
    characters.setActionError(describeError(err) || t('characters.errors.restore'))
  } finally {
    restoring.value = false
  }
}

function askDelete(): void {
  menuOpen.value = false
  confirmDelete.value = true
  void nextTick(() => cancelButton.value?.focus())
}

function cancelDelete(): void {
  if (deletePending.value) return
  confirmDelete.value = false
}

async function confirmRemove(): Promise<void> {
  if (deletePending.value) return
  deletePending.value = true
  try {
    await characters.deleteCharacter(props.character.id)
    ui.success(t('characters.toast.deleted'))
  } catch (err) {
    confirmDelete.value = false
    characters.setActionError(describeError(err) || t('characters.errors.delete'))
  } finally {
    deletePending.value = false
  }
}

function runMenu(key: string): void {
  if (key === 'rename') startRename()
  else if (key === 'archive') void archive()
  else if (key === 'delete') askDelete()
}
</script>

<template>
  <article
    ref="root"
    class="card relative p-0 transition-colors hover:border-line-strong"
    :aria-label="character.name"
  >
    <!-- Inline rename -->
    <div v-if="editing" class="p-4 pr-4 sm:p-5">
      <div class="flex items-start gap-3">
        <AvatarBadge
          :name="editName || character.name"
          :color="character.summary.avatar_color"
        />
        <div class="min-w-0 flex-1">
          <label class="sr-only" :for="`rename-${character.id}`">
            {{ t('characters.card.renameLabel') }}
          </label>
          <div class="flex items-center gap-2">
            <input
              :id="`rename-${character.id}`"
              ref="nameInput"
              v-model="editName"
              type="text"
              class="input min-w-0 flex-1"
              maxlength="100"
              autocomplete="off"
              :disabled="renamePending"
              :aria-invalid="editError ? 'true' : undefined"
              :aria-describedby="editError ? `rename-error-${character.id}` : undefined"
              @keydown.enter.prevent="submitRename"
              @keydown.esc.prevent="cancelRename"
              @input="editError = ''"
            />
            <button
              type="button"
              class="btn btn-primary shrink-0"
              style="min-height: 40px; padding: 8px 12px"
              :disabled="renamePending"
              :aria-label="t('characters.card.saveRename')"
              @click="submitRename"
            >
              <span v-if="renamePending" class="spinner" aria-hidden="true"></span>
              <span v-else aria-hidden="true">✓</span>
            </button>
            <button
              type="button"
              class="btn btn-ghost shrink-0"
              style="min-height: 40px; padding: 8px 10px"
              :disabled="renamePending"
              :aria-label="t('characters.card.cancelRename')"
              @click="cancelRename"
            >
              ✕
            </button>
          </div>
          <p
            v-if="editError"
            :id="`rename-error-${character.id}`"
            class="field-error mt-1.5"
            role="alert"
          >
            {{ editError }}
          </p>
        </div>
      </div>
    </div>

    <!-- Inline delete confirmation -->
    <div
      v-else-if="confirmDelete"
      class="p-4 sm:p-5"
      role="alertdialog"
      :aria-labelledby="`delete-title-${character.id}`"
    >
      <div class="flex items-start gap-3">
        <AvatarBadge :name="character.name" :color="character.summary.avatar_color" />
        <div class="min-w-0 flex-1">
          <h3 class="truncate font-semibold">{{ character.name }}</h3>
          <p class="truncate text-sm text-muted">{{ meta }}</p>
        </div>
      </div>
      <p :id="`delete-title-${character.id}`" class="mt-3 text-sm font-semibold">
        {{ t('characters.card.deleteConfirm', { name: character.name }) }}
      </p>
      <p class="mt-1 text-xs text-muted">{{ t('characters.card.deleteHint') }}</p>
      <div class="mt-4 flex flex-wrap justify-end gap-2">
        <button
          ref="cancelButton"
          type="button"
          class="btn btn-secondary btn-sm"
          :disabled="deletePending"
          @click="cancelDelete"
        >
          {{ t('common.cancel') }}
        </button>
        <button
          type="button"
          class="btn btn-danger-solid btn-sm"
          :disabled="deletePending"
          @click="confirmRemove"
        >
          <span v-if="deletePending" class="spinner" aria-hidden="true"></span>
          <span>{{ deletePending ? t('characters.card.deleting') : t('characters.card.delete') }}</span>
        </button>
      </div>
    </div>

    <!-- Normal card -->
    <template v-else>
      <RouterLink
        :to="{ name: 'characterSheet', params: { id: character.id } }"
        class="group flex items-start gap-3 rounded-card p-4 pr-10 sm:p-5 sm:pr-11"
        :aria-label="t('characters.card.open', { name: character.name })"
      >
        <AvatarBadge :name="character.name" :color="character.summary.avatar_color" />
        <div class="min-w-0 flex-1">
          <div class="flex min-w-0 items-center gap-2">
            <h3 class="truncate font-semibold leading-snug">{{ character.name }}</h3>
            <span
              v-if="isArchived"
              class="shrink-0 rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted"
            >
              {{ t('characters.card.archivedChip') }}
            </span>
          </div>
          <p class="truncate text-sm text-muted" :title="meta">{{ meta }}</p>
          <div class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted"
            >
              {{ rulesetShort }}
            </span>
            <time
              class="text-xs text-subtle"
              :datetime="character.updated_at"
              :title="fullUpdated"
            >
              {{ relativeUpdated }}
            </time>
          </div>
        </div>
        <span
          class="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-lg text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-ink"
          aria-hidden="true"
        >
          ›
        </span>
      </RouterLink>

      <!-- Archived card actions -->
      <div
        v-if="isArchived"
        class="flex flex-wrap gap-2 border-t border-line px-4 py-3 sm:px-5"
      >
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          :disabled="restoring"
          @click="restore"
        >
          <span v-if="restoring" class="spinner" aria-hidden="true"></span>
          <span>{{ t('characters.card.restore') }}</span>
        </button>
        <button type="button" class="btn btn-danger btn-sm" @click="askDelete">
          {{ t('characters.card.delete') }}
        </button>
      </div>

      <!-- Active card menu trigger -->
      <button
        v-if="!isArchived"
        type="button"
        class="btn btn-ghost absolute right-2 top-2.5 z-10"
        style="min-height: 36px; width: 36px; padding: 0"
        :aria-label="t('characters.card.menu')"
        aria-haspopup="menu"
        :aria-expanded="menuOpen"
        @click.stop="toggleMenu"
      >
        <span aria-hidden="true">⋯</span>
      </button>

      <!-- Desktop popover -->
      <Transition name="fade">
        <div
          v-if="menuOpen && isDesktop"
          role="menu"
          class="absolute right-2 top-12 z-30 w-48 overflow-hidden rounded-card border border-line bg-surface p-1.5 shadow-xl"
          @click.stop
        >
          <button
            v-for="item in menuItems"
            :key="item.key"
            type="button"
            role="menuitem"
            class="menu-item"
            :class="item.danger ? 'text-danger' : ''"
            @click="runMenu(item.key)"
          >
            {{ item.label }}
          </button>
        </div>
      </Transition>

      <!-- Mobile bottom sheet menu -->
      <BaseDialog
        v-if="menuOpen && !isDesktop"
        :open="true"
        :title="t('characters.card.menuTitle')"
        :subtitle="character.name"
        size="sm"
        @close="menuOpen = false"
      >
        <div class="flex flex-col gap-1" role="menu">
          <button
            v-for="item in menuItems"
            :key="item.key"
            type="button"
            role="menuitem"
            class="menu-item min-h-[48px] text-base"
            :class="item.danger ? 'text-danger' : ''"
            @click="runMenu(item.key)"
          >
            {{ item.label }}
          </button>
        </div>
      </BaseDialog>
    </template>
  </article>
</template>
