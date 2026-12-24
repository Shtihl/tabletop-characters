<script setup lang="ts">
import { computed, ref } from 'vue'

import WizardChoiceCard from '@/components/wizard/WizardChoiceCard.vue'
import {
  ABILITY_LABELS,
  ZERO_BONUSES,
  type AbilityBonuses,
  type AbilityKey,
} from '@/shared/dnd'
import type { SrdEntry } from '@/shared/srd'
import {
  backgroundAbilityChoices,
  backgroundDataOf,
  defaultBackgroundBonuses,
  findEntryByRef,
  type WizardDraft,
  type WizardSrdBundle,
} from '@/shared/wizard'

const props = defineProps<{
  draft: WizardDraft
  srd: WizardSrdBundle
}>()

const query = ref('')

const is2024 = computed(() => props.draft.system === 'dnd5e-2024')

const filteredBackgrounds = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return props.srd.backgrounds.filter((entry) => {
    if (!needle) return true
    return (
      entry.name.toLowerCase().includes(needle) ||
      entry.slug.toLowerCase().includes(needle) ||
      entry.summary.toLowerCase().includes(needle)
    )
  })
})

const selectedEntry = computed(() =>
  findEntryByRef(props.srd.backgrounds, props.draft.background_ref),
)
const selectedData = computed(() => backgroundDataOf(selectedEntry.value))
const abilityChoices = computed(() => backgroundAbilityChoices(selectedEntry.value))

const featEntry = computed(() => {
  const slug = selectedData.value?.feat?.slug
  if (!slug) return null
  return props.srd.feats.find((entry) => entry.slug === slug) ?? null
})
const featDescription = computed(() => {
  const description = featEntry.value?.data?.description
  return typeof description === 'string' ? description : ''
})

const mode = computed<'2+1' | '1+1+1'>(() => props.draft.background_bonus_mode)

function selectBackground(entry: SrdEntry): void {
  if (props.draft.background_ref === entry.ref) return
  const choices = backgroundAbilityChoices(entry)
  props.draft.background_ref = entry.ref
  props.draft.tool_choices = []
  props.draft.background_equipment_option = null
  props.draft.slot_choices = Object.fromEntries(
    Object.entries(props.draft.slot_choices).filter(([key]) => !key.startsWith('bg:')),
  )
  if (props.draft.system === 'dnd5e-2024') {
    props.draft.background_bonuses = defaultBackgroundBonuses(
      props.draft.background_bonus_mode,
      choices,
    )
  } else {
    props.draft.background_bonus_mode = '2+1'
    props.draft.background_bonuses = { ...ZERO_BONUSES }
  }
}

function setMode(next: '2+1' | '1+1+1'): void {
  if (!is2024.value || props.draft.background_bonus_mode === next) return
  props.draft.background_bonus_mode = next
  props.draft.background_bonuses = defaultBackgroundBonuses(next, abilityChoices.value)
}

function setBonus(key: AbilityKey, rawValue: number): void {
  if (!is2024.value || !abilityChoices.value.includes(key)) return
  const next: AbilityBonuses = { ...ZERO_BONUSES, ...props.draft.background_bonuses }
  const value = Number(rawValue)
  if (value === 2) {
    for (const ability of abilityChoices.value) next[ability] = 0
    next[key] = 2
  } else if (value === 1) {
    for (const ability of abilityChoices.value) {
      if (ability !== key && next[ability] === 1) next[ability] = 0
    }
    next[key] = 1
  } else {
    next[key] = 0
  }
  props.draft.background_bonuses = next
}

function bonusValue(key: AbilityKey): number {
  return Number(props.draft.background_bonuses[key] ?? 0)
}
</script>

<template>
  <div class="space-y-4">
    <div class="field">
      <label class="sr-only" for="wizard-background-search">Поиск предыстории</label>
      <input
        id="wizard-background-search"
        v-model="query"
        type="search"
        class="input"
        autocomplete="off"
        placeholder="Поиск предыстории…"
      />
    </div>

    <div v-if="filteredBackgrounds.length" class="grid gap-3 sm:grid-cols-2">
      <WizardChoiceCard
        v-for="entry in filteredBackgrounds"
        :key="entry.ref"
        :entry="entry"
        :selected="draft.background_ref === entry.ref"
        @select="selectBackground"
      />
    </div>
    <p v-else class="rounded-control border border-line bg-surface p-4 text-sm text-muted">
      Ничего не найдено.
    </p>

    <section
      v-if="selectedEntry && selectedData"
      class="space-y-4 rounded-control border border-line bg-surface p-4"
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="text-base font-semibold">{{ selectedEntry.name }}</h3>
          <p class="mt-0.5 text-xs text-muted">
            {{
              is2024
                ? 'Черта происхождения и бонусы характеристик из редакции 2024'
                : 'Предыстория редакции 2014: навыки, инструменты, языки и снаряжение'
            }}
          </p>
        </div>
        <span
          class="rounded-chip border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent"
        >
          SRD
        </span>
      </div>

      <div v-if="is2024" class="space-y-3 rounded-control border border-line bg-raised/40 p-3">
        <div>
          <h4 class="text-sm font-semibold">Бонусы характеристик</h4>
          <p class="mt-1 text-xs text-muted">
            Выберите распределение для трёх характеристик предыстории:
            {{ abilityChoices.map((key) => ABILITY_LABELS[key]).join(', ') }}.
          </p>
        </div>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Распределение бонусов">
          <button
            type="button"
            class="min-h-[38px] rounded-chip border px-3 py-1.5 text-xs font-semibold"
            :class="
              mode === '2+1'
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="mode === '2+1'"
            @click="setMode('2+1')"
          >
            +2 / +1
          </button>
          <button
            type="button"
            class="min-h-[38px] rounded-chip border px-3 py-1.5 text-xs font-semibold"
            :class="
              mode === '1+1+1'
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="mode === '1+1+1'"
            @click="setMode('1+1+1')"
          >
            +1 / +1 / +1
          </button>
        </div>

        <div v-if="mode === '1+1+1'" class="flex flex-wrap gap-1.5">
          <span
            v-for="key in abilityChoices"
            :key="key"
            class="rounded-chip border border-accent/40 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent"
          >
            {{ ABILITY_LABELS[key] }} +1
          </span>
        </div>
        <div v-else class="space-y-2">
          <div
            v-for="key in abilityChoices"
            :key="key"
            class="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface px-3 py-2"
          >
            <span class="text-sm">{{ ABILITY_LABELS[key] }}</span>
            <div class="flex items-center gap-1.5" role="group" :aria-label="`Бонус ${ABILITY_LABELS[key]}`">
              <button
                type="button"
                class="min-h-[34px] rounded-chip border px-2.5 py-1 text-xs font-semibold"
                :class="
                  bonusValue(key) === 0
                    ? 'border-line-strong bg-raised text-ink'
                    : 'border-line bg-surface text-muted hover:border-line-strong'
                "
                :aria-pressed="bonusValue(key) === 0"
                @click="setBonus(key, 0)"
              >
                0
              </button>
              <button
                type="button"
                class="min-h-[34px] rounded-chip border px-2.5 py-1 text-xs font-semibold"
                :class="
                  bonusValue(key) === 1
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line bg-surface text-muted hover:border-line-strong'
                "
                :aria-pressed="bonusValue(key) === 1"
                @click="setBonus(key, 1)"
              >
                +1
              </button>
              <button
                type="button"
                class="min-h-[34px] rounded-chip border px-2.5 py-1 text-xs font-semibold"
                :class="
                  bonusValue(key) === 2
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line bg-surface text-muted hover:border-line-strong'
                "
                :aria-pressed="bonusValue(key) === 2"
                @click="setBonus(key, 2)"
              >
                +2
              </button>
            </div>
          </div>
          <p class="text-xs text-muted">
            Назначьте ровно один бонус +2 и один бонус +1 разным характеристикам.
          </p>
        </div>
      </div>

      <div v-else class="rounded-control border border-line bg-raised/40 p-3">
        <p class="text-xs leading-relaxed text-muted">
          В D&D 5e 2014 предыстория не даёт бонусов характеристик — их дают раса и подраса.
          Навыки, инструменты, языки и снаряжение предыстории всё равно попадут в лист.
        </p>
      </div>

      <div
        v-if="is2024 && selectedData.origin_feat"
        class="rounded-control border border-line bg-raised/40 p-3"
      >
        <h4 class="text-xs font-semibold uppercase tracking-wide text-muted">
          Черта происхождения
        </h4>
        <p class="mt-1 text-sm font-semibold">{{ selectedData.origin_feat }}</p>
        <p v-if="featDescription" class="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted">
          {{ featDescription.slice(0, 1200) }}
        </p>
      </div>

      <div
        v-if="!is2024 && selectedData.feature"
        class="rounded-control border border-line bg-raised/40 p-3"
      >
        <h4 class="text-xs font-semibold uppercase tracking-wide text-muted">
          Особенность предыстории
        </h4>
        <p class="mt-1 text-sm font-semibold">{{ selectedData.feature.name }}</p>
        <p class="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted">
          {{ selectedData.feature.description.slice(0, 1200) }}
        </p>
      </div>
    </section>
  </div>
</template>
