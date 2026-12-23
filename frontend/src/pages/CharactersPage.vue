<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import AppShell from '@/app/layout/AppShell.vue'
import BaseDialog from '@/components/BaseDialog.vue'
import CharacterCard from '@/components/characters/CharacterCard.vue'
import CreateCharacterDialog from '@/components/characters/CreateCharacterDialog.vue'
import { RULESET_CODES, pluralizeRu, rulesetLabelKey } from '@/shared/characters'
import type {
  CharacterDetail,
  CharacterListStatus,
  CharacterSort,
  RulesetCode,
} from '@/shared/types'
import { useCharactersStore } from '@/stores/characters'

const { t } = useI18n()
const router = useRouter()
const characters = useCharactersStore()

const queryInput = ref(characters.q)
const filtersOpen = ref(false)
const createOpen = ref(false)
let searchTimer: number | null = null

const statusOptions = computed<{ value: CharacterListStatus; label: string }[]>(() => [
  { value: 'active', label: t('characters.statusActive') },
  { value: 'archived', label: t('characters.statusArchived') },
  { value: 'all', label: t('characters.statusAll') },
])
const sortOptions = computed<{ value: CharacterSort; label: string }[]>(() => [
  { value: 'updated', label: t('characters.sortUpdated') },
  { value: 'name', label: t('characters.sortName') },
])

const countLabel = computed(() => {
  const word = pluralizeRu(characters.total, {
    one: t('characters.countOne'),
    few: t('characters.countFew'),
    many: t('characters.countMany'),
  })
  return `${characters.total} ${word}`
})
const showInitialSkeleton = computed(() => characters.loading && !characters.loaded)
const showEmptyState = computed(
  () =>
    characters.loaded &&
    !characters.error &&
    characters.items.length === 0 &&
    characters.total === 0,
)

function cancelPendingSearch(): void {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer)
    searchTimer = null
  }
}

function onSearchInput(): void {
  cancelPendingSearch()
  searchTimer = window.setTimeout(() => {
    searchTimer = null
    void characters.setQuery(queryInput.value)
  }, 250)
}

function submitSearch(): void {
  cancelPendingSearch()
  void characters.setQuery(queryInput.value)
}

watch(
  () => characters.q,
  (value) => {
    if (value !== queryInput.value) {
      cancelPendingSearch()
      queryInput.value = value
    }
  },
)

onMounted(() => {
  void characters.load()
})

onBeforeUnmount(cancelPendingSearch)

function changeStatus(event: Event): void {
  const value = (event.target as HTMLSelectElement).value as CharacterListStatus
  void characters.setStatus(value)
}

function changeSort(event: Event): void {
  const value = (event.target as HTMLSelectElement).value as CharacterSort
  void characters.setSort(value)
}

function resetAllFilters(): void {
  cancelPendingSearch()
  queryInput.value = ''
  filtersOpen.value = false
  void characters.resetFilters()
}

function openCreate(): void {
  createOpen.value = true
}

function onCreated(detail: CharacterDetail): void {
  createOpen.value = false
  void router.push({ name: 'characterSheet', params: { id: detail.id } })
}

function onWizard(ruleset: RulesetCode): void {
  createOpen.value = false
  void router.push({ name: 'characterWizard', query: { ruleset } })
}
</script>

<template>
  <AppShell>
    <div class="space-y-4 pb-20 md:pb-0 sm:space-y-5">
      <header class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">
            {{ t('characters.title') }}
          </h1>
          <p class="mt-1 flex items-center gap-2 text-sm text-muted" aria-live="polite">
            <span>{{ countLabel }}</span>
            <span
              v-if="characters.loading && characters.loaded"
              class="spinner"
              aria-hidden="true"
            ></span>
          </p>
        </div>
        <button
          type="button"
          class="btn btn-primary hidden shrink-0 md:inline-flex"
          @click="openCreate"
        >
          <span aria-hidden="true">+</span>
          <span>{{ t('characters.create') }}</span>
        </button>
      </header>

      <!-- Toolbar -->
      <section class="space-y-3" :aria-label="t('characters.searchLabel')">
        <div class="flex items-center gap-2">
          <div class="relative min-w-0 flex-1">
            <span
              class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden="true"
            >
              <svg
                viewBox="0 0 20 20"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
              >
                <circle cx="8.5" cy="8.5" r="5.5" />
                <path d="m13 13 4 4" />
              </svg>
            </span>
            <label class="sr-only" for="character-search">
              {{ t('characters.searchLabel') }}
            </label>
            <input
              id="character-search"
              v-model="queryInput"
              type="search"
              class="input pl-9"
              autocomplete="off"
              :placeholder="t('characters.searchPlaceholder')"
              @input="onSearchInput"
              @keydown.enter.prevent="submitSearch"
            />
          </div>

          <button
            type="button"
            class="btn btn-secondary relative shrink-0 md:hidden"
            :aria-expanded="filtersOpen"
            aria-haspopup="dialog"
            @click="filtersOpen = true"
          >
            <span>{{ t('characters.filters') }}</span>
            <span
              v-if="characters.filterBadgeCount > 0"
              class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-accent-contrast"
              aria-hidden="true"
            >
              {{ characters.filterBadgeCount }}
            </span>
          </button>

          <div class="hidden shrink-0 items-center gap-2 md:flex">
            <label class="sr-only" for="list-status">{{ t('characters.statusLabel') }}</label>
            <select
              id="list-status"
              class="input w-auto"
              :value="characters.status"
              @change="changeStatus"
            >
              <option v-for="option in statusOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
            <label class="sr-only" for="list-sort">{{ t('characters.sortLabel') }}</label>
            <select
              id="list-sort"
              class="input w-auto"
              :value="characters.sort"
              @change="changeSort"
            >
              <option v-for="option in sortOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </div>
        </div>

        <div
          class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
          role="group"
          :aria-label="t('characters.rulesetFilterLabel')"
        >
          <button
            type="button"
            class="min-h-[36px] shrink-0 rounded-chip border px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="
              characters.ruleset === null
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
            "
            :aria-pressed="characters.ruleset === null"
            @click="characters.setRuleset(null)"
          >
            {{ t('characters.rulesetAll') }}
          </button>
          <button
            v-for="code in RULESET_CODES"
            :key="code"
            type="button"
            class="min-h-[36px] shrink-0 rounded-chip border px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="
              characters.ruleset === code
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
            "
            :aria-pressed="characters.ruleset === code"
            @click="characters.setRuleset(code)"
          >
            {{ t(rulesetLabelKey(code)) }}
          </button>
        </div>
      </section>

      <!-- Error banners -->
      <div v-if="characters.actionError" class="banner banner-danger" role="alert">
        <span class="min-w-0 flex-1">{{ characters.actionError }}</span>
        <button
          type="button"
          class="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold"
          :aria-label="t('common.close')"
          @click="characters.clearActionError()"
        >
          ✕
        </button>
      </div>
      <div v-if="characters.error" class="banner banner-danger" role="alert">
        <div class="min-w-0 flex-1">
          <p>{{ t('characters.loadError') }}</p>
          <p class="mt-0.5 text-xs opacity-80">{{ characters.error }}</p>
        </div>
        <button
          type="button"
          class="btn btn-secondary btn-sm shrink-0"
          :disabled="characters.loading"
          @click="characters.load()"
        >
          {{ t('common.retry') }}
        </button>
      </div>

      <!-- Initial loading -->
      <div
        v-if="showInitialSkeleton"
        class="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3"
        aria-hidden="true"
      >
        <p class="sr-only" role="status">{{ t('characters.loading') }}</p>
        <div v-for="n in 3" :key="n" class="card space-y-3">
          <div class="flex items-start gap-3">
            <div class="skeleton h-10 w-10 rounded-full"></div>
            <div class="flex-1 space-y-2">
              <div class="skeleton h-4 w-1/2"></div>
              <div class="skeleton h-3 w-2/3"></div>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <div class="skeleton h-5 w-16 rounded-full"></div>
            <div class="skeleton h-4 w-20"></div>
          </div>
        </div>
      </div>

      <!-- Empty states -->
      <section
        v-else-if="showEmptyState"
        class="card flex flex-col items-center px-5 py-10 text-center sm:py-14"
      >
        <template v-if="characters.hasNarrowingFilters">
          <h2 class="text-lg font-semibold">{{ t('characters.emptyFilterTitle') }}</h2>
          <p class="mt-2 max-w-md text-sm leading-relaxed text-muted">
            {{ t('characters.emptyFilterText') }}
          </p>
          <button type="button" class="btn btn-secondary mt-5" @click="resetAllFilters">
            {{ t('characters.resetFilters') }}
          </button>
        </template>
        <template v-else>
          <svg
            class="text-accent"
            viewBox="0 0 48 48"
            width="48"
            height="48"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M24 4 42 14v20L24 44 6 34V14L24 4Z" />
            <path d="M24 4v18l18-8M24 22 6 14M24 22l18 12M24 22 6 34M24 44V22" />
          </svg>
          <h2 class="mt-4 text-lg font-semibold">{{ t('characters.emptyTitle') }}</h2>
          <p class="mt-2 max-w-md text-sm leading-relaxed text-muted">
            {{ t('characters.emptyText') }}
          </p>
          <button type="button" class="btn btn-primary mt-5" @click="openCreate">
            <span aria-hidden="true">+</span>
            <span>{{ t('characters.createFirst') }}</span>
          </button>
        </template>
      </section>

      <!-- Cards -->
      <div
        v-else-if="characters.items.length > 0"
        class="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        <CharacterCard
          v-for="character in characters.items"
          :key="character.id"
          :character="character"
        />
      </div>
    </div>

    <!-- Mobile create FAB -->
    <button
      type="button"
      class="btn btn-primary fixed right-4 z-20 h-14 w-14 rounded-full p-0 shadow-xl md:hidden"
      style="bottom: max(16px, env(safe-area-inset-bottom))"
      :aria-label="t('characters.create')"
      @click="openCreate"
    >
      <span class="text-2xl leading-none" aria-hidden="true">+</span>
    </button>

    <!-- Mobile filters bottom sheet -->
    <BaseDialog
      v-if="filtersOpen"
      :open="true"
      :title="t('characters.filtersTitle')"
      size="sm"
      @close="filtersOpen = false"
    >
      <div class="space-y-4">
        <div class="field">
          <label class="label" for="sheet-status">{{ t('characters.statusLabel') }}</label>
          <select
            id="sheet-status"
            class="input"
            :value="characters.status"
            @change="changeStatus"
          >
            <option v-for="option in statusOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </div>
        <div class="field">
          <label class="label" for="sheet-sort">{{ t('characters.sortLabel') }}</label>
          <select
            id="sheet-sort"
            class="input"
            :value="characters.sort"
            @change="changeSort"
          >
            <option v-for="option in sortOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </div>
        <button
          type="button"
          class="btn btn-secondary btn-block"
          :disabled="!characters.hasNarrowingFilters"
          @click="resetAllFilters"
        >
          {{ t('characters.resetFilters') }}
        </button>
      </div>
      <template #footer>
        <button type="button" class="btn btn-primary btn-block" @click="filtersOpen = false">
          {{ t('characters.filtersApply') }}
        </button>
      </template>
    </BaseDialog>

    <CreateCharacterDialog
      v-if="createOpen"
      :initial-ruleset="characters.ruleset"
      @close="createOpen = false"
      @created="onCreated"
      @wizard="onWizard"
    />
  </AppShell>
</template>
