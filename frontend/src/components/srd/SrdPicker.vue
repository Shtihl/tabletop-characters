<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import BaseDialog from '@/components/BaseDialog.vue'
import { describeError } from '@/shared/api'
import {
  SRD_KIND_LABELS,
  entryDescription,
  entryFacts,
  searchSrdEntries,
  type SrdEntry,
  type SrdKind,
} from '@/shared/srd'
import type { RulesetCode } from '@/shared/types'

const props = withDefaults(
  defineProps<{
    open: boolean
    rulesetCode: RulesetCode
    kinds: SrdKind[]
    title: string
    initialKind?: SrdKind | null
    allowSeparate?: boolean
    separateLabel?: string
  }>(),
  { initialKind: null, allowSeparate: false, separateLabel: 'Добавить отдельно' },
)

const emit = defineEmits<{
  close: []
  select: [entry: SrdEntry, separate: boolean]
}>()

const query = ref('')
const kind = ref<SrdKind | null>(props.initialKind ?? props.kinds[0] ?? null)
const items = ref<SrdEntry[]>([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const expanded = ref<Record<string, boolean>>({})
let searchTimer: number | null = null
let requestSeq = 0

const showKinds = computed(() => props.kinds.length > 1)
const allLabel = computed(() =>
  props.kinds.length === 1 ? SRD_KIND_LABELS[props.kinds[0]!] : 'Все',
)

function cancelTimer(): void {
  if (searchTimer !== null) {
    window.clearTimeout(searchTimer)
    searchTimer = null
  }
}

async function runSearch(): Promise<void> {
  const seq = ++requestSeq
  loading.value = true
  error.value = ''
  try {
    const response = await searchSrdEntries(props.rulesetCode, {
      kind: showKinds.value ? kind.value : (props.kinds[0] ?? null),
      q: query.value,
      limit: 100,
    })
    if (seq !== requestSeq) return
    const allowed = new Set(props.kinds)
    items.value = response.items.filter((entry) => allowed.has(entry.kind))
    total.value = response.total
  } catch (err) {
    if (seq !== requestSeq) return
    items.value = []
    total.value = 0
    error.value = describeError(err)
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

function scheduleSearch(): void {
  cancelTimer()
  searchTimer = window.setTimeout(() => {
    searchTimer = null
    void runSearch()
  }, 250)
}

function selectKind(next: SrdKind | null): void {
  if (kind.value === next) return
  kind.value = next
  void runSearch()
}

function toggleDetails(entry: SrdEntry): void {
  expanded.value = {
    ...expanded.value,
    [entry.ref]: !expanded.value[entry.ref],
  }
}

function choose(entry: SrdEntry, separate: boolean): void {
  emit('select', entry, separate)
}

watch(
  () => props.open,
  (open) => {
    if (!open) {
      cancelTimer()
      return
    }
    query.value = ''
    kind.value = props.initialKind ?? props.kinds[0] ?? null
    expanded.value = {}
    items.value = []
    total.value = 0
    error.value = ''
    void runSearch()
  },
  { immediate: true },
)

watch(query, () => scheduleSearch())

watch(
  () => props.kinds,
  () => {
    if (!props.open) return
    if (kind.value && !props.kinds.includes(kind.value)) {
      kind.value = props.kinds[0] ?? null
    }
  },
)

onBeforeUnmount(cancelTimer)
</script>

<template>
  <BaseDialog
    v-if="open"
    :open="true"
    :title="title"
    :subtitle="`SRD · ${rulesetCode === 'dnd5e-2014' ? '5.1' : '5.2'}`"
    size="lg"
    @close="emit('close')"
  >
    <div class="space-y-3">
      <div class="relative">
        <label class="sr-only" for="srd-picker-search">Поиск по SRD</label>
        <input
          id="srd-picker-search"
          v-model="query"
          type="search"
          class="input"
          autocomplete="off"
          placeholder="Поиск по названию…"
        />
      </div>

      <div
        v-if="showKinds"
        class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        role="group"
        aria-label="Тип записей"
      >
        <button
          type="button"
          class="min-h-[36px] shrink-0 rounded-chip border px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            kind === null
              ? 'border-accent bg-accent/15 text-accent'
              : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
          "
          :aria-pressed="kind === null"
          @click="selectKind(null)"
        >
          {{ allLabel }}
        </button>
        <button
          v-for="option in kinds"
          :key="option"
          type="button"
          class="min-h-[36px] shrink-0 rounded-chip border px-3 py-1.5 text-xs font-semibold transition-colors"
          :class="
            kind === option
              ? 'border-accent bg-accent/15 text-accent'
              : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'
          "
          :aria-pressed="kind === option"
          @click="selectKind(option)"
        >
          {{ SRD_KIND_LABELS[option] }}
        </button>
      </div>

      <div v-if="error" class="banner banner-danger" role="alert">
        <div class="min-w-0 flex-1">
          <p>Не удалось загрузить SRD</p>
          <p class="mt-0.5 text-xs opacity-80">{{ error }}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-sm shrink-0" @click="runSearch">
          Повторить
        </button>
      </div>

      <div v-if="loading" class="space-y-2" aria-hidden="true">
        <div v-for="n in 4" :key="n" class="rounded-control border border-line p-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1 space-y-2">
              <div class="skeleton h-4 w-1/3"></div>
              <div class="skeleton h-3 w-2/3"></div>
            </div>
            <div class="skeleton h-9 w-20"></div>
          </div>
        </div>
      </div>

      <div
        v-else-if="!error && items.length === 0"
        class="rounded-control border border-dashed border-line px-4 py-8 text-center"
      >
        <p class="text-sm font-semibold">Ничего не найдено</p>
        <p class="mt-1 text-xs text-muted">Попробуйте изменить запрос или выбрать другой тип.</p>
      </div>

      <ul v-else-if="!error" class="space-y-2">
        <li
          v-for="entry in items"
          :key="entry.ref"
          class="rounded-control border border-line bg-surface p-3"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-sm font-semibold leading-snug">{{ entry.name }}</span>
                <span
                  class="rounded-chip border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent"
                >
                  SRD
                </span>
              </div>
              <p v-if="entry.summary" class="mt-1 line-clamp-2 text-xs text-muted">
                {{ entry.summary }}
              </p>
              <button
                type="button"
                class="mt-2 text-xs font-semibold text-accent"
                :aria-expanded="Boolean(expanded[entry.ref])"
                @click="toggleDetails(entry)"
              >
                {{ expanded[entry.ref] ? 'Скрыть подробности' : 'Подробнее' }}
              </button>
            </div>
            <div class="flex shrink-0 flex-col gap-1.5">
              <button
                type="button"
                class="btn btn-primary btn-sm"
                @click="choose(entry, false)"
              >
                Добавить
              </button>
              <button
                v-if="allowSeparate"
                type="button"
                class="btn btn-secondary btn-sm whitespace-nowrap"
                @click="choose(entry, true)"
              >
                {{ separateLabel }}
              </button>
            </div>
          </div>

          <div v-if="expanded[entry.ref]" class="mt-3 space-y-2 border-t border-line pt-3">
            <dl
              v-if="entryFacts(entry).length"
              class="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-2"
            >
              <div v-for="fact in entryFacts(entry)" :key="fact.label" class="flex gap-1">
                <dt class="text-muted">{{ fact.label }}:</dt>
                <dd class="min-w-0 text-ink">{{ fact.value }}</dd>
              </div>
            </dl>
            <p class="whitespace-pre-line text-xs leading-relaxed text-muted">
              {{ entryDescription(entry).slice(0, 1200) }}
            </p>
          </div>
        </li>
      </ul>
      <p v-if="!loading && !error && total > items.length" class="text-center text-xs text-muted">
        Показано {{ items.length }} из {{ total }}. Уточните поиск, чтобы увидеть остальные.
      </p>
    </div>
  </BaseDialog>
</template>
