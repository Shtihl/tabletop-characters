<script setup lang="ts">
import { computed } from 'vue'

import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  ABILITY_SHORT,
  abilityModifier,
  formatSigned,
  type AbilityKey,
  type AbilityScores,
} from '@/shared/dnd'
import {
  POINT_BUY_BUDGET,
  POINT_BUY_COST,
  STANDARD_ARRAY,
  backgroundBonusesOf,
  defaultBaseAbilities,
  findEntryByRef,
  finalAbilities,
  pointBuyRemaining,
  pointBuyUsed,
  speciesBonuses,
  type AbilityMethod,
  type WizardDraft,
  type WizardSrdBundle,
} from '@/shared/wizard'

const props = defineProps<{
  draft: WizardDraft
  srd: WizardSrdBundle
}>()

const METHODS: { id: AbilityMethod; label: string; hint: string }[] = [
  {
    id: 'point_buy',
    label: 'Покупка очков',
    hint: '27 очков, значения от 8 до 15',
  },
  {
    id: 'standard_array',
    label: 'Стандартный набор',
    hint: '15, 14, 13, 12, 10, 8',
  },
  {
    id: 'manual',
    label: 'Ручной ввод',
    hint: 'Любые значения от 1 до 30',
  },
]

const speciesEntry = computed(() => findEntryByRef(props.srd.species, props.draft.species_ref))
const subspeciesEntry = computed(() =>
  findEntryByRef(props.srd.subspecies, props.draft.subspecies_ref),
)

const speciesBonus = computed(() =>
  speciesBonuses(props.draft, speciesEntry.value, subspeciesEntry.value),
)
const backgroundBonus = computed(() => backgroundBonusesOf(props.draft))
const finalScores = computed(() => finalAbilities(props.draft, props.srd))

const remaining = computed(() => pointBuyRemaining(props.draft.base_abilities))
const used = computed(() => pointBuyUsed(props.draft.base_abilities))

function setMethod(method: AbilityMethod): void {
  if (props.draft.ability_method === method) return
  props.draft.ability_method = method
  props.draft.base_abilities = defaultBaseAbilities(method)
}

function adjustPointBuy(key: AbilityKey, delta: number): void {
  if (props.draft.ability_method !== 'point_buy') return
  const nextValue = props.draft.base_abilities[key] + delta
  if (nextValue < 8 || nextValue > 15) return
  const next: AbilityScores = { ...props.draft.base_abilities, [key]: nextValue }
  if (pointBuyRemaining(next) < 0) return
  props.draft.base_abilities = next
}

function costOf(value: number): number {
  return POINT_BUY_COST[value] ?? 0
}

function setStandard(key: AbilityKey, event: Event): void {
  if (props.draft.ability_method !== 'standard_array') return
  const value = Number((event.target as HTMLSelectElement).value)
  if (!STANDARD_ARRAY.includes(value)) return
  const current = props.draft.base_abilities
  if (current[key] === value) return
  const next: AbilityScores = { ...current, [key]: value }
  const otherKey = ABILITY_KEYS.find(
    (other) => other !== key && current[other] === value,
  )
  if (otherKey) next[otherKey] = current[key]!
  props.draft.base_abilities = next
}

function setManual(key: AbilityKey, event: Event): void {
  if (props.draft.ability_method !== 'manual') return
  const raw = Number((event.target as HTMLInputElement).value)
  const value = Number.isFinite(raw) ? Math.min(30, Math.max(1, Math.round(raw))) : 10
  props.draft.base_abilities = { ...props.draft.base_abilities, [key]: value }
}

function shuffleStandard(): void {
  if (props.draft.ability_method !== 'standard_array') return
  const current = props.draft.base_abilities
  const rotated: AbilityScores = {
    str: current.dex,
    dex: current.con,
    con: current.int,
    int: current.wis,
    wis: current.cha,
    cha: current.str,
  }
  props.draft.base_abilities = rotated
}

function scoreNote(key: AbilityKey): string {
  const parts = [`база ${props.draft.base_abilities[key]}`]
  const s = Number(speciesBonus.value[key] ?? 0)
  const b = Number(backgroundBonus.value[key] ?? 0)
  if (s) parts.push(`вид ${formatSigned(s)}`)
  if (b) parts.push(`предыстория ${formatSigned(b)}`)
  return parts.join(' + ').replace(/ \+ -/g, ' − ')
}
</script>

<template>
  <div class="space-y-4">
    <div>
      <p class="text-xs font-semibold uppercase tracking-wide text-muted">Метод</p>
      <div class="mt-2 grid gap-2 sm:grid-cols-3" role="group" aria-label="Метод характеристик">
        <button
          v-for="method in METHODS"
          :key="method.id"
          type="button"
          class="rounded-control border p-3 text-left transition-colors"
          :class="
            draft.ability_method === method.id
              ? 'border-accent bg-accent/5 ring-1 ring-accent/30'
              : 'border-line bg-surface hover:border-line-strong'
          "
          :aria-pressed="draft.ability_method === method.id"
          @click="setMethod(method.id)"
        >
          <span class="block text-sm font-semibold">{{ method.label }}</span>
          <span class="mt-0.5 block text-xs text-muted">{{ method.hint }}</span>
        </button>
      </div>
    </div>

    <div
      v-if="draft.ability_method === 'point_buy'"
      class="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface px-3 py-2.5 text-sm"
      role="status"
    >
      <span class="font-semibold">
        Осталось очков:
        <span :class="remaining === 0 ? 'text-success' : 'text-warning'">{{ remaining }}</span>
        / {{ POINT_BUY_BUDGET }}
      </span>
      <span class="text-xs text-muted">Потрачено {{ used }} из {{ POINT_BUY_BUDGET }}</span>
    </div>
    <div
      v-else-if="draft.ability_method === 'standard_array'"
      class="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface px-3 py-2.5 text-sm"
    >
      <span class="text-xs text-muted">
        Значения можно менять местами: выбор занятого числа поменяет характеристики.
      </span>
      <button type="button" class="btn btn-secondary btn-sm" @click="shuffleStandard">
        Перемешать
      </button>
    </div>
    <p v-else class="text-xs text-muted">
      Введите значения от 1 до 30. Итоговые значения с учётом бонусов не могут превышать 30.
    </p>

    <div class="space-y-2">
      <div
        v-for="key in ABILITY_KEYS"
        :key="key"
        class="rounded-control border border-line bg-surface p-3"
      >
        <div class="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <div class="flex w-28 shrink-0 items-baseline gap-1.5">
            <span class="text-xs font-bold tracking-wide text-muted">{{ ABILITY_SHORT[key] }}</span>
            <span class="truncate text-sm font-medium">{{ ABILITY_LABELS[key] }}</span>
          </div>

          <div v-if="draft.ability_method === 'point_buy'" class="flex items-center gap-1.5">
            <button
              type="button"
              class="btn btn-secondary"
              style="min-width: 40px; min-height: 40px; padding: 6px"
              :disabled="draft.base_abilities[key] <= 8 || remaining <= 0"
              :aria-label="`Уменьшить ${ABILITY_LABELS[key]}`"
              @click="adjustPointBuy(key, -1)"
            >
              −
            </button>
            <span class="w-9 text-center text-base font-semibold tabular-nums">
              {{ draft.base_abilities[key] }}
            </span>
            <button
              type="button"
              class="btn btn-secondary"
              style="min-width: 40px; min-height: 40px; padding: 6px"
              :disabled="
                draft.base_abilities[key] >= 15 ||
                remaining < costOf(draft.base_abilities[key] + 1) - costOf(draft.base_abilities[key])
              "
              :aria-label="`Увеличить ${ABILITY_LABELS[key]}`"
              @click="adjustPointBuy(key, 1)"
            >
              +
            </button>
          </div>

          <div v-else-if="draft.ability_method === 'standard_array'" class="w-28">
            <label class="sr-only" :for="`standard-${key}`">
              Значение {{ ABILITY_LABELS[key] }}
            </label>
            <select
              :id="`standard-${key}`"
              class="input"
              style="min-height: 40px; padding: 6px 32px 6px 10px"
              :value="draft.base_abilities[key]"
              @change="setStandard(key, $event)"
            >
              <option v-for="value in STANDARD_ARRAY" :key="value" :value="value">
                {{ value }} ({{ formatSigned(abilityModifier(value)) }})
              </option>
            </select>
          </div>

          <div v-else class="w-24">
            <label class="sr-only" :for="`manual-${key}`">
              Значение {{ ABILITY_LABELS[key] }}
            </label>
            <input
              :id="`manual-${key}`"
              type="number"
              class="input"
              style="min-height: 40px; padding: 6px 8px"
              min="1"
              max="30"
              step="1"
              :value="draft.base_abilities[key]"
              @change="setManual(key, $event)"
            />
          </div>

          <div class="ml-auto flex shrink-0 items-baseline gap-2">
            <span class="text-lg font-semibold tabular-nums">{{ finalScores[key] }}</span>
            <span class="text-xs font-semibold text-muted">
              {{ formatSigned(abilityModifier(finalScores[key])) }}
            </span>
          </div>
        </div>
        <p class="mt-1.5 text-[11px] text-muted">
          {{ scoreNote(key) }}
          <span v-if="draft.ability_method === 'point_buy'">
            · стоимость {{ costOf(draft.base_abilities[key]) }}
          </span>
        </p>
      </div>
    </div>

    <p class="text-xs leading-relaxed text-muted">
      Итоговые значения: база + бонусы вида и подрасы (2014) или предыстории (2024). Эти значения
      попадут в лист персонажа.
    </p>
  </div>
</template>
