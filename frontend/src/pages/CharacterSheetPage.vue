<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { onBeforeRouteLeave, useRoute, useRouter, type RouteLocationNormalized } from 'vue-router'

import AppShell from '@/app/layout/AppShell.vue'
import AvatarBadge from '@/components/AvatarBadge.vue'
import BaseDialog from '@/components/BaseDialog.vue'
import SheetAbilitiesSection from '@/components/sheet/SheetAbilitiesSection.vue'
import SheetBasicsSection from '@/components/sheet/SheetBasicsSection.vue'
import SheetCombatSection from '@/components/sheet/SheetCombatSection.vue'
import SheetFeaturesSection from '@/components/sheet/SheetFeaturesSection.vue'
import SheetInventorySection from '@/components/sheet/SheetInventorySection.vue'
import SheetNotesSection from '@/components/sheet/SheetNotesSection.vue'
import SheetSpellsSection from '@/components/sheet/SheetSpellsSection.vue'
import { ApiError, describeError } from '@/shared/api'
import { characterMeta, rulesetShortLabelKey } from '@/shared/characters'
import { useDndSheet } from '@/shared/dndSheet'
import type { RulesetCode } from '@/shared/types'
import { useCharactersStore } from '@/stores/characters'
import { useUiStore } from '@/stores/ui'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const characters = useCharactersStore()
const ui = useUiStore()

const characterId = computed(() => String(route.params.id ?? ''))
const rulesetCode = ref<RulesetCode>('dnd5e-2024')
const sheet = useDndSheet(characterId.value, rulesetCode)
const {
  character,
  data,
  computed: computedSheet,
  name,
  ruleErrors,
  fieldErrors,
  saveState,
  dirty,
  saving,
  previewing,
  previewError,
  saveError,
  loadError,
  missing,
  loading,
  conflictOpen,
  load,
  save,
  reloadLatest,
  retryPreview,
  dismissConflict,
  dispose,
} = sheet

const isDesktop = ref(true)
let media: MediaQueryList | null = null
let allowLeave = false
let pendingRoute: RouteLocationNormalized | null = null

const menuOpen = ref(false)
const menuRoot = ref<HTMLElement | null>(null)
const leaveOpen = ref(false)
const archiveConfirmOpen = ref(false)
const deleteOpen = ref(false)
const deleting = ref(false)
const deleteError = ref('')

const TABS = [
  { id: 'overview', label: 'Обзор' },
  { id: 'combat', label: 'Бой' },
  { id: 'magic', label: 'Магия' },
  { id: 'features', label: 'Особенности' },
  { id: 'inventory', label: 'Инвентарь' },
  { id: 'notes', label: 'Заметки' },
] as const
type TabId = (typeof TABS)[number]['id']

const isDnd = computed(
  () => character.value !== null && character.value.ruleset_code !== 'daggerheart',
)
const dndRuleset = computed<'dnd5e-2014' | 'dnd5e-2024'>(() =>
  character.value?.ruleset_code === 'dnd5e-2014' ? 'dnd5e-2014' : 'dnd5e-2024',
)
const meta = computed(() =>
  character.value
    ? characterMeta(character.value, {
        level: (level) => `Ур. ${level}`,
        empty: 'Пустой лист',
      })
    : '',
)
const saveLabel = computed(() => {
  switch (saveState.value) {
    case 'saved':
      return 'Сохранено'
    case 'dirty':
      return 'Есть изменения'
    case 'saving':
      return 'Сохранение…'
    case 'error':
      return 'Ошибка сохранения'
    case 'conflict':
      return 'Конфликт версий'
  }
})
const saveStatusClass = computed(() => {
  switch (saveState.value) {
    case 'saved':
      return 'border-success-line bg-success-soft text-success'
    case 'dirty':
      return 'border-warning-line bg-warning-soft text-warning'
    case 'saving':
      return 'border-info-line bg-info-soft text-info'
    case 'error':
    case 'conflict':
      return 'border-danger-line bg-danger-soft text-danger'
  }
})

const activeTab = computed<TabId>(() => {
  const hash = route.hash.replace(/^#/, '')
  return TABS.some((tab) => tab.id === hash) ? (hash as TabId) : 'overview'
})

function selectTab(id: TabId): void {
  if (activeTab.value === id) return
  void router.replace({ hash: `#${id}` })
}

watch(
  () => character.value?.ruleset_code,
  (code) => {
    if (code) rulesetCode.value = code
  },
  { immediate: true },
)

watch([character, name], () => {
  if (typeof document === 'undefined') return
  if (character.value) {
    document.title = `${name.value.trim() || character.value.name} — Лист персонажа — Tabletop Characters`
  }
})

watch(missing, (isMissing) => {
  if (!isMissing) return
  allowLeave = true
  ui.error('Персонаж был удалён')
  void router.replace({ name: 'characters' })
})

function updateDesktop(event?: MediaQueryListEvent): void {
  isDesktop.value = event ? event.matches : (media?.matches ?? true)
}

function onDocumentClick(event: MouseEvent): void {
  if (!menuOpen.value) return
  const root = menuRoot.value
  if (root && event.target instanceof Node && !root.contains(event.target)) {
    menuOpen.value = false
  }
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') menuOpen.value = false
}

function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (!dirty.value || allowLeave) return
  event.preventDefault()
  event.returnValue = ''
}

function confirmLeave(): void {
  leaveOpen.value = false
  const target = pendingRoute
  pendingRoute = null
  if (!target) return
  allowLeave = true
  void router.push(target)
}

function stayOnPage(): void {
  pendingRoute = null
  leaveOpen.value = false
}

onBeforeRouteLeave((to) => {
  if (allowLeave) return true
  if (to.name === 'characterSheet' && String(to.params.id ?? '') === characterId.value) {
    return true
  }
  if (!dirty.value) return true
  pendingRoute = to
  leaveOpen.value = true
  return false
})

async function saveSheet(): Promise<void> {
  await save()
}

async function loadLatest(): Promise<void> {
  await reloadLatest()
}

function keepEditingAfterConflict(): void {
  dismissConflict()
}

function askArchive(): void {
  menuOpen.value = false
  if (dirty.value) archiveConfirmOpen.value = true
  else void doArchive()
}

function undoArchiveFromSheet(id: string): void {
  void (async () => {
    try {
      await characters.restoreCharacter(id)
      ui.success('Персонаж возвращён из архива')
    } catch (error) {
      ui.error(describeError(error) || 'Не удалось вернуть персонажа из архива')
    }
  })()
}

async function doArchive(): Promise<void> {
  archiveConfirmOpen.value = false
  if (!character.value) return
  const id = character.value.id
  try {
    allowLeave = true
    await characters.archiveCharacter(id)
    ui.notifyAction(
      'Персонаж в архиве',
      'Вернуть',
      () => undoArchiveFromSheet(id),
      'info',
      6000,
    )
    await router.push({ name: 'characters' })
  } catch (error) {
    allowLeave = false
    ui.error(describeError(error) || 'Не удалось архивировать персонажа')
  }
}

async function restoreCharacter(): Promise<void> {
  menuOpen.value = false
  if (!character.value) return
  const id = character.value.id
  try {
    const updated = await characters.restoreCharacter(id)
    character.value.status = updated.status
    character.value.archived_at = updated.archived_at
    character.value.updated_at = updated.updated_at
    ui.success('Персонаж возвращён из архива')
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      missing.value = true
      return
    }
    ui.error(describeError(error) || 'Не удалось вернуть персонажа из архива')
  }
}

function askDelete(): void {
  menuOpen.value = false
  deleteError.value = ''
  deleteOpen.value = true
}

async function confirmDelete(): Promise<void> {
  if (deleting.value || !character.value) return
  deleting.value = true
  deleteError.value = ''
  try {
    allowLeave = true
    await characters.deleteCharacter(character.value.id)
    deleteOpen.value = false
    ui.success('Персонаж удалён')
    await router.push({ name: 'characters' })
  } catch (error) {
    allowLeave = false
    if (error instanceof ApiError && error.status === 404) {
      deleteOpen.value = false
      missing.value = true
      return
    }
    deleteError.value = describeError(error) || 'Не удалось удалить персонажа'
  } finally {
    deleting.value = false
  }
}

function backToCharacters(): void {
  void router.push({ name: 'characters' })
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
  window.addEventListener('beforeunload', onBeforeUnload)
  if (typeof window.matchMedia === 'function') {
    media = window.matchMedia('(min-width: 1024px)')
    updateDesktop()
    media.addEventListener?.('change', updateDesktop)
  }
  void load()
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
  window.removeEventListener('beforeunload', onBeforeUnload)
  media?.removeEventListener?.('change', updateDesktop)
  dispose()
})
</script>

<template>
  <AppShell wide>
    <div class="space-y-4 pb-24 sm:space-y-5 lg:pb-0">
      <!-- Loading -->
      <div v-if="loading" class="card space-y-3" aria-hidden="true">
        <div class="flex items-start gap-3">
          <div class="skeleton h-12 w-12 rounded-full"></div>
          <div class="flex-1 space-y-2">
            <div class="skeleton h-5 w-1/3"></div>
            <div class="skeleton h-3 w-1/2"></div>
          </div>
        </div>
        <div class="grid gap-3 lg:grid-cols-3">
          <div class="skeleton h-72 w-full"></div>
          <div class="skeleton h-72 w-full"></div>
          <div class="skeleton h-72 w-full"></div>
        </div>
      </div>

      <!-- Load error -->
      <template v-else-if="loadError">
        <RouterLink class="btn btn-ghost btn-sm -ml-2" :to="{ name: 'characters' }">
          <span aria-hidden="true">←</span>
          <span>Персонажи</span>
        </RouterLink>
        <div class="banner banner-danger" role="alert">
          <div class="min-w-0 flex-1">
            <p>Не удалось загрузить персонажа</p>
            <p class="mt-0.5 text-xs opacity-80">{{ loadError }}</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm shrink-0" @click="load">
            Повторить
          </button>
        </div>
      </template>

      <!-- Deleted / not found -->
      <section v-else-if="missing" class="card flex flex-col items-center px-5 py-10 text-center">
        <h1 class="text-lg font-semibold">Персонаж был удалён</h1>
        <p class="mt-2 max-w-md text-sm text-muted">
          Возможно, он был удалён или ссылка устарела.
        </p>
        <button type="button" class="btn btn-primary mt-5" @click="backToCharacters">
          К списку персонажей
        </button>
      </section>

      <template v-else-if="character && data">
        <!-- Sticky sheet header -->
        <header
          class="z-20 rounded-card border border-line bg-surface/95 px-3 py-2.5 shadow-card backdrop-blur sm:px-4 lg:sticky lg:top-14"
        >
          <div class="flex flex-wrap items-center gap-2 sm:gap-3">
            <RouterLink class="btn btn-ghost btn-sm shrink-0" :to="{ name: 'characters' }">
              <span aria-hidden="true">←</span>
              <span class="hidden sm:inline">Персонажи</span>
            </RouterLink>
            <AvatarBadge
              :name="name || character.name"
              :color="data.avatar_color || character.summary.avatar_color"
              size="md"
            />
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <input
                  v-model="name"
                  class="input min-w-0 max-w-[360px] flex-1 font-semibold"
                  style="min-height: 38px; padding: 6px 9px"
                  maxlength="100"
                  aria-label="Имя персонажа"
                  :aria-invalid="fieldErrors.name ? 'true' : undefined"
                />
                <span
                  class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted"
                >
                  {{ t(rulesetShortLabelKey(character.ruleset_code)) }}
                </span>
                <span
                  v-if="character.status === 'archived'"
                  class="rounded-chip border border-warning-line bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning"
                >
                  Архив
                </span>
              </div>
              <p class="mt-0.5 truncate text-xs text-muted">{{ meta }}</p>
              <p v-if="fieldErrors.name" class="field-error">{{ fieldErrors.name }}</p>
            </div>

            <div class="ml-auto flex items-center gap-2">
              <span
                v-if="isDnd"
                class="inline-flex items-center gap-1.5 rounded-chip border px-2 py-1 text-[11px] font-semibold"
                :class="saveStatusClass"
                role="status"
                aria-live="polite"
              >
                <span v-if="saveState === 'saving' || previewing" class="spinner" aria-hidden="true"></span>
                {{ saveLabel }}
              </span>
              <button
                v-if="isDnd"
                type="button"
                class="btn btn-primary btn-sm hidden lg:inline-flex"
                :disabled="!dirty || saving"
                @click="saveSheet"
              >
                {{ saving ? 'Сохранение…' : 'Сохранить' }}
              </button>
              <div ref="menuRoot" class="relative">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  style="min-width: 38px; padding: 6px 10px"
                  :aria-expanded="menuOpen"
                  aria-haspopup="menu"
                  aria-label="Действия с персонажем"
                  @click="menuOpen = !menuOpen"
                >
                  ⋯
                </button>
                <Transition name="fade">
                  <div
                    v-if="menuOpen"
                    role="menu"
                    class="absolute right-0 z-40 mt-1.5 w-52 overflow-hidden rounded-card border border-line bg-surface p-1.5 shadow-xl"
                  >
                    <button
                      v-if="character.status === 'archived'"
                      type="button"
                      role="menuitem"
                      class="menu-item"
                      @click="restoreCharacter"
                    >
                      Вернуть из архива
                    </button>
                    <button
                      v-else
                      type="button"
                      role="menuitem"
                      class="menu-item"
                      @click="askArchive"
                    >
                      В архив
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      class="menu-item text-danger"
                      @click="askDelete"
                    >
                      Удалить
                    </button>
                  </div>
                </Transition>
              </div>
            </div>
          </div>
        </header>

        <!-- Daggerheart placeholder -->
        <template v-if="!isDnd">
          <section class="card flex flex-col items-center px-5 py-10 text-center">
            <h2 class="text-lg font-semibold">Лист персонажа</h2>
            <p class="mt-2 max-w-lg text-sm leading-relaxed text-muted">
              Полный лист Daggerheart появится на этапе 4. Пока можно создать пустой лист и
              заполнить его позже.
            </p>
            <RouterLink class="btn btn-secondary mt-5" :to="{ name: 'characters' }">
              К списку персонажей
            </RouterLink>
          </section>
        </template>

        <template v-else>
          <!-- Error banners -->
          <div v-if="saveError" class="banner banner-danger" role="alert">
            <span class="min-w-0 flex-1">{{ saveError }}</span>
            <button
              type="button"
              class="btn btn-secondary btn-sm shrink-0"
              :disabled="saving"
              @click="saveSheet"
            >
              Повторить
            </button>
          </div>
          <div v-if="saveState === 'conflict'" class="banner banner-danger" role="alert">
            <span class="min-w-0 flex-1">
              Конфликт версий: персонаж изменён в другом месте. Несохранённые изменения остались на
              странице.
            </span>
            <button
              type="button"
              class="btn btn-secondary btn-sm shrink-0"
              @click="conflictOpen = true"
            >
              Открыть
            </button>
          </div>
          <div v-if="previewError" class="banner banner-warning" role="alert">
            <span class="min-w-0 flex-1">
              Не удалось пересчитать лист: {{ previewError }}. Изменения сохранены на странице.
            </span>
            <button
              type="button"
              class="btn btn-secondary btn-sm shrink-0"
              :disabled="previewing"
              @click="retryPreview"
            >
              Повторить
            </button>
          </div>
          <div v-if="ruleErrors.length" class="banner banner-warning" role="status">
            <div class="min-w-0 flex-1">
              <p class="font-semibold">Проверьте лист</p>
              <ul class="mt-1 list-inside list-disc space-y-0.5 text-xs">
                <li v-for="(issue, index) in ruleErrors.slice(0, 6)" :key="`${issue.path}-${index}`">
                  {{ issue.message }}
                </li>
              </ul>
            </div>
          </div>

          <!-- Desktop 3-column layout -->
          <div
            v-if="isDesktop"
            class="grid grid-cols-[300px_minmax(380px,1fr)_330px] items-start gap-4"
          >
            <div class="min-w-0 space-y-4">
              <SheetBasicsSection :data="data" :ruleset-code="dndRuleset" />
              <SheetAbilitiesSection :data="data" :computed="computedSheet" />
            </div>
            <div class="min-w-0 space-y-4">
              <SheetCombatSection :data="data" :computed="computedSheet" :ruleset-code="dndRuleset" />
              <SheetSpellsSection :data="data" :computed="computedSheet" :ruleset-code="dndRuleset" />
            </div>
            <div class="min-w-0 space-y-4">
              <SheetFeaturesSection :data="data" :ruleset-code="dndRuleset" />
              <SheetInventorySection :data="data" :computed="computedSheet" :ruleset-code="dndRuleset" />
              <SheetNotesSection :data="data" />
            </div>
          </div>

          <!-- Mobile tabs -->
          <div v-else>
            <div
              class="sticky top-0 z-20 -mx-4 flex gap-1.5 overflow-x-auto border-b border-line bg-surface/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6"
              role="tablist"
              aria-label="Разделы листа"
            >
              <button
                v-for="tab in TABS"
                :id="`sheet-tab-${tab.id}`"
                :key="tab.id"
                type="button"
                role="tab"
                class="min-h-[38px] shrink-0 rounded-chip border px-3 py-1.5 text-xs font-semibold transition-colors"
                :class="
                  activeTab === tab.id
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
                "
                :aria-selected="activeTab === tab.id"
                :aria-controls="`sheet-panel-${tab.id}`"
                :tabindex="activeTab === tab.id ? 0 : -1"
                @click="selectTab(tab.id)"
              >
                {{ tab.label }}
              </button>
            </div>

            <div
              :id="`sheet-panel-${activeTab}`"
              class="mt-3 space-y-4"
              role="tabpanel"
              :aria-labelledby="`sheet-tab-${activeTab}`"
            >
              <template v-if="activeTab === 'overview'">
                <SheetBasicsSection :data="data" :ruleset-code="dndRuleset" />
                <SheetAbilitiesSection :data="data" :computed="computedSheet" />
              </template>
              <SheetCombatSection
                v-else-if="activeTab === 'combat'"
                :data="data"
                :computed="computedSheet"
                :ruleset-code="dndRuleset"
              />
              <SheetSpellsSection
                v-else-if="activeTab === 'magic'"
                :data="data"
                :computed="computedSheet"
                :ruleset-code="dndRuleset"
              />
              <SheetFeaturesSection
                v-else-if="activeTab === 'features'"
                :data="data"
                :ruleset-code="dndRuleset"
              />
              <SheetInventorySection
                v-else-if="activeTab === 'inventory'"
                :data="data"
                :computed="computedSheet"
                :ruleset-code="dndRuleset"
              />
              <SheetNotesSection v-else :data="data" />
            </div>
          </div>

          <!-- Mobile sticky save bar -->
          <div
            class="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 pt-2.5 backdrop-blur lg:hidden"
            style="padding-bottom: max(10px, env(safe-area-inset-bottom))"
          >
            <div class="mx-auto flex max-w-5xl items-center gap-3">
              <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold">{{ saveLabel }}</p>
                <p class="truncate text-[11px] text-muted">
                  {{
                    previewing
                      ? 'Пересчитываем…'
                      : dirty
                        ? 'Изменения хранятся на этом устройстве до сохранения'
                        : 'Все изменения сохранены'
                  }}
                </p>
              </div>
              <button
                type="button"
                class="btn btn-primary shrink-0"
                :disabled="!dirty || saving"
                @click="saveSheet"
              >
                {{ saving ? 'Сохранение…' : 'Сохранить' }}
              </button>
            </div>
          </div>
        </template>
      </template>
    </div>

    <!-- Conflict dialog -->
    <BaseDialog
      v-if="conflictOpen"
      :open="true"
      title="Персонаж изменён в другом месте"
      size="sm"
      @close="keepEditingAfterConflict"
    >
      <p class="text-sm leading-relaxed text-muted">
        Персонаж изменён в другом месте. Загрузить актуальную версию? Несохранённые изменения будут
        потеряны.
      </p>
      <template #footer>
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn btn-secondary" @click="keepEditingAfterConflict">
            Остаться здесь
          </button>
          <button type="button" class="btn btn-primary" @click="loadLatest">
            Загрузить актуальную
          </button>
        </div>
      </template>
    </BaseDialog>

    <!-- Unsaved leave dialog -->
    <BaseDialog
      v-if="leaveOpen"
      :open="true"
      title="Выйти без сохранения?"
      size="sm"
      @close="stayOnPage"
    >
      <p class="text-sm leading-relaxed text-muted">
        Есть несохранённые изменения. Если выйти сейчас, они будут потеряны.
      </p>
      <template #footer>
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn btn-secondary" @click="stayOnPage">Остаться</button>
          <button type="button" class="btn btn-danger-solid" @click="confirmLeave">
            Выйти без сохранения
          </button>
        </div>
      </template>
    </BaseDialog>

    <!-- Archive with unsaved changes dialog -->
    <BaseDialog
      v-if="archiveConfirmOpen"
      :open="true"
      title="Архивировать персонажа?"
      size="sm"
      @close="archiveConfirmOpen = false"
    >
      <p class="text-sm leading-relaxed text-muted">
        Есть несохранённые изменения. Они будут потеряны при архивации.
      </p>
      <template #footer>
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn btn-secondary" @click="archiveConfirmOpen = false">
            Отмена
          </button>
          <button type="button" class="btn btn-primary" @click="doArchive">В архив</button>
        </div>
      </template>
    </BaseDialog>

    <!-- Delete dialog -->
    <BaseDialog
      v-if="deleteOpen && character"
      :open="true"
      title="Удалить персонажа?"
      size="sm"
      @close="deleteOpen = false"
    >
      <p class="text-sm leading-relaxed text-muted">
        Удалить персонажа «{{ character.name }}»? Это действие нельзя отменить.
      </p>
      <div v-if="deleteError" class="banner banner-danger mt-3" role="alert">
        {{ deleteError }}
      </div>
      <template #footer>
        <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="deleting"
            @click="deleteOpen = false"
          >
            Отмена
          </button>
          <button
            type="button"
            class="btn btn-danger-solid"
            :disabled="deleting"
            @click="confirmDelete"
          >
            <span v-if="deleting" class="spinner" aria-hidden="true"></span>
            <span>{{ deleting ? 'Удаление…' : 'Удалить' }}</span>
          </button>
        </div>
      </template>
    </BaseDialog>
  </AppShell>
</template>
