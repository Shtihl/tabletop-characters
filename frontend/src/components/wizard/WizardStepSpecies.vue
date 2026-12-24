<script setup lang="ts">
import { computed, ref } from 'vue'

import WizardChoiceCard from '@/components/wizard/WizardChoiceCard.vue'
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  ABILITY_SHORT,
  formatSigned,
  type AbilityKey,
} from '@/shared/dnd'
import type { SrdEntry } from '@/shared/srd'
import {
  findEntryByRef,
  speciesBonuses,
  speciesDataOf,
  subspeciesDataOf,
  type WizardDraft,
  type WizardSrdBundle,
} from '@/shared/wizard'

const props = defineProps<{
  draft: WizardDraft
  srd: WizardSrdBundle
}>()

const query = ref('')

const is2014 = computed(() => props.draft.system === 'dnd5e-2014')

const filteredSpecies = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return props.srd.species.filter((entry) => {
    if (!needle) return true
    return (
      entry.name.toLowerCase().includes(needle) ||
      entry.slug.toLowerCase().includes(needle) ||
      entry.summary.toLowerCase().includes(needle)
    )
  })
})

const selectedEntry = computed(() => findEntryByRef(props.srd.species, props.draft.species_ref))
const selectedData = computed(() => speciesDataOf(selectedEntry.value))
const selectedSubspeciesEntry = computed(() =>
  findEntryByRef(props.srd.subspecies, props.draft.subspecies_ref),
)
const selectedSubspeciesData = computed(() => subspeciesDataOf(selectedSubspeciesEntry.value))

const subspeciesOptions = computed(() => {
  const data = selectedData.value
  if (!data) return []
  return props.srd.subspecies.filter((entry) => {
    const subspecies = subspeciesDataOf(entry)
    return subspecies !== null && subspecies.species_slug === data.slug
  })
})

const choiceInfo = computed(() => {
  if (!is2014.value) return null
  return selectedData.value?.ability_bonus_choices ?? null
})

const chosenChoiceCount = computed(() => {
  const info = choiceInfo.value
  if (!info) return 0
  return ABILITY_KEYS.filter(
    (key) =>
      info.from.includes(key) && Number(props.draft.species_bonus_choices[key] ?? 0) > 0,
  ).length
})

const bonuses = computed(() =>
  speciesBonuses(props.draft, selectedEntry.value, selectedSubspeciesEntry.value),
)

const bonusSummary = computed(() => {
  const rows: { key: AbilityKey; label: string; value: number }[] = []
  for (const key of ABILITY_KEYS) {
    const value = Number(bonuses.value[key] ?? 0)
    if (value !== 0) {
      rows.push({ key, label: ABILITY_LABELS[key], value })
    }
  }
  return rows
})

const traits = computed(() => [
  ...(selectedData.value?.traits ?? []),
  ...(selectedSubspeciesData.value?.traits ?? []),
])

const creatureTypeNote = computed(() =>
  is2014.value
    ? 'Бонусы характеристик от расы и подрасы учитываются на шаге «Характеристики».'
    : 'В D&D 5e 2024 вид не даёт бонусов характеристик — их даёт предыстория. Здесь важны только размер и черты вида.',
)

function selectSpecies(entry: SrdEntry): void {
  if (props.draft.species_ref === entry.ref) return
  const data = speciesDataOf(entry)
  props.draft.species_ref = entry.ref
  props.draft.subspecies_ref = null
  props.draft.species_bonus_choices = {}
  props.draft.species_size = ''
  const options = data?.size_options ?? []
  if (options.length && (data?.size === 'Small' || data?.size === 'Medium') && options.includes(data.size)) {
    props.draft.species_size = data.size
  }
}

function selectSubspecies(entry: SrdEntry): void {
  props.draft.subspecies_ref = entry.ref
}

function toggleChoiceBonus(key: AbilityKey): void {
  const info = choiceInfo.value
  if (!info || !info.from.includes(key)) return
  const current = { ...props.draft.species_bonus_choices }
  if (Number(current[key] ?? 0) > 0) {
    delete current[key]
    props.draft.species_bonus_choices = current
    return
  }
  if (chosenChoiceCount.value >= info.choose) return
  current[key] = info.amount
  props.draft.species_bonus_choices = current
}

function setSize(value: 'Small' | 'Medium'): void {
  props.draft.species_size = value
}
</script>

<template>
  <div class="space-y-4">
    <div class="field">
      <label class="sr-only" for="wizard-species-search">Поиск вида</label>
      <input
        id="wizard-species-search"
        v-model="query"
        type="search"
        class="input"
        autocomplete="off"
        placeholder="Поиск вида…"
      />
    </div>

    <div v-if="filteredSpecies.length" class="grid gap-3 sm:grid-cols-2">
      <WizardChoiceCard
        v-for="entry in filteredSpecies"
        :key="entry.ref"
        :entry="entry"
        :selected="draft.species_ref === entry.ref"
        @select="selectSpecies"
      />
    </div>
    <p v-else class="rounded-control border border-line bg-surface p-4 text-sm text-muted">
      Ничего не найдено.
    </p>

    <section
      v-if="selectedEntry && selectedData"
      class="rounded-control border border-line bg-surface p-4"
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 class="text-base font-semibold">{{ selectedEntry.name }}</h3>
          <p class="mt-0.5 text-xs text-muted">
            Размер:
            {{
              selectedData.size_options?.length
                ? selectedData.size_options.join(' / ')
                : selectedData.size
            }}
            · Скорость: {{ selectedData.speed }} фт.
          </p>
        </div>
        <span
          class="rounded-chip border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent"
        >
          SRD
        </span>
      </div>

      <p class="mt-2 text-xs leading-relaxed text-muted">{{ creatureTypeNote }}</p>

      <div v-if="selectedData.size_options?.length" class="mt-3 space-y-1.5">
        <p class="text-xs font-semibold text-muted">Размер персонажа</p>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Размер персонажа">
          <button
            v-for="size in selectedData.size_options"
            :key="size"
            type="button"
            class="min-h-[36px] rounded-chip border px-3 py-1.5 text-xs font-semibold"
            :class="
              draft.species_size === size
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="draft.species_size === size"
            @click="setSize(size as 'Small' | 'Medium')"
          >
            {{ size === 'Small' ? 'Маленький (Small)' : 'Средний (Medium)' }}
          </button>
        </div>
      </div>

      <div v-if="subspeciesOptions.length" class="mt-4 space-y-2 border-t border-line pt-3">
        <h4 class="text-sm font-semibold">
          {{ is2014 ? 'Подраса' : 'Линия / происхождение' }}
        </h4>
        <p class="text-xs text-muted">
          Выберите один из вариантов, доступных для вида {{ selectedEntry.name }}.
        </p>
        <div class="grid gap-2 sm:grid-cols-2">
          <WizardChoiceCard
            v-for="entry in subspeciesOptions"
            :key="entry.ref"
            :entry="entry"
            :selected="draft.subspecies_ref === entry.ref"
            @select="selectSubspecies"
          />
        </div>
      </div>

      <div v-if="is2014 && choiceInfo" class="mt-4 space-y-2 border-t border-line pt-3">
        <h4 class="text-sm font-semibold">
          Бонусы характеристик: выберите {{ choiceInfo.choose }} из списка
        </h4>
        <p class="text-xs text-muted">
          +{{ choiceInfo.amount }} к каждой выбранной характеристике. Выбрано:
          {{ chosenChoiceCount }} из {{ choiceInfo.choose }}.
        </p>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Выбор бонусов характеристик">
          <button
            v-for="key in choiceInfo.from"
            :key="key"
            type="button"
            class="min-h-[38px] rounded-chip border px-3 py-1.5 text-xs font-semibold"
            :class="
              Number(draft.species_bonus_choices[key] ?? 0) > 0
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="Number(draft.species_bonus_choices[key] ?? 0) > 0"
            @click="toggleChoiceBonus(key)"
          >
            {{ ABILITY_LABELS[key] }} +{{ choiceInfo.amount }}
          </button>
        </div>
      </div>

      <div v-if="is2014" class="mt-3">
        <p class="text-xs font-semibold text-muted">Бонусы характеристик вида</p>
        <div v-if="bonusSummary.length" class="mt-1 flex flex-wrap gap-1.5">
          <span
            v-for="row in bonusSummary"
            :key="row.key"
            class="rounded-chip border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent"
          >
            {{ ABILITY_SHORT[row.key] }} {{ formatSigned(row.value) }}
          </span>
        </div>
        <p v-else class="mt-1 text-xs text-muted">Нет бонусов характеристик.</p>
      </div>

      <div v-if="traits.length" class="mt-4 border-t border-line pt-3">
        <p class="text-xs font-semibold text-muted">Черты вида</p>
        <ul class="mt-1.5 space-y-1.5">
          <li v-for="trait in traits" :key="trait.name" class="text-xs">
            <span class="font-semibold text-ink">{{ trait.name }}.</span>
            <span class="text-muted"> {{ trait.description }}</span>
          </li>
        </ul>
      </div>
    </section>
  </div>
</template>
