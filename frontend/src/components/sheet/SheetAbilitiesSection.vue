<script setup lang="ts">
import { computed } from 'vue'

import SheetOverrideInput from '@/components/sheet/SheetOverrideInput.vue'
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  ABILITY_SHORT,
  SKILL_ABILITY,
  SKILL_KEYS,
  SKILL_LABELS,
  SKILL_STATE_LABELS,
  abilityModifier,
  formatSigned,
  type AbilityKey,
  type DndComputed,
  type DndSheet,
  type SkillKey,
  type SkillState,
} from '@/shared/dnd'

const props = defineProps<{
  data: DndSheet
  computed: DndComputed | null
}>()

const modifier = computed(() => {
  const result = {} as Record<AbilityKey, number>
  for (const key of ABILITY_KEYS) {
    result[key] = props.computed?.modifiers?.[key] ?? abilityModifier(props.data.abilities[key])
  }
  return result
})

const saveBonus = (key: AbilityKey): number =>
  props.computed?.saving_throws?.[key] ??
  modifier.value[key] + (props.data.saving_throws[key] ? (props.computed?.proficiency_bonus ?? 2) : 0)

const skillBonus = (key: SkillKey): number => {
  if (props.computed?.skills?.[key] !== undefined) return props.computed.skills[key]
  const state = props.data.skills[key]
  const pb = props.computed?.proficiency_bonus ?? 2
  const extra = state === 'proficient' ? pb : state === 'expertise' ? pb * 2 : 0
  return modifier.value[SKILL_ABILITY[key]] + extra
}

const proficiencyBonus = computed(() => props.computed?.proficiency_bonus ?? 2)
const passivePerception = computed(
  () => props.computed?.passive_perception ?? 10 + skillBonus('perception'),
)

function setAbilityScore(key: AbilityKey, event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  props.data.abilities[key] = Number.isFinite(value)
    ? Math.min(30, Math.max(1, Math.round(value)))
    : 10
}

function setSkillState(key: SkillKey, event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (value === 'none' || value === 'proficient' || value === 'expertise') {
    props.data.skills[key] = value
  }
}

function stateLabel(state: SkillState): string {
  return SKILL_STATE_LABELS[state]
}

function setProficiencyOverride(value: number | null): void {
  props.data.overrides.proficiency_bonus = value
}

function setPassiveOverride(value: number | null): void {
  props.data.overrides.passive_perception = value
}
</script>

<template>
  <div class="space-y-4">
    <section class="card space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-base font-semibold">Характеристики</h2>
        <span class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted">
          Бонус мастерства {{ formatSigned(proficiencyBonus) }}
        </span>
      </div>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <div
          v-for="key in ABILITY_KEYS"
          :key="key"
          class="rounded-control border border-line bg-surface px-2.5 py-2 text-center"
        >
          <label class="block text-[11px] font-semibold uppercase tracking-wide text-muted" :for="`ability-${key}`">
            {{ ABILITY_SHORT[key] }}
          </label>
          <input
            :id="`ability-${key}`"
            type="number"
            class="input mt-1 text-center"
            style="min-height: 38px; padding: 6px 4px"
            :value="data.abilities[key]"
            min="1"
            max="30"
            :aria-label="ABILITY_LABELS[key]"
            @input="setAbilityScore(key, $event)"
          />
          <div class="mt-1 text-xs font-semibold text-accent tabular-nums">
            {{ formatSigned(modifier[key]) }}
          </div>
        </div>
      </div>
      <div class="grid gap-2 sm:grid-cols-2">
        <SheetOverrideInput
          label="Бонус мастерства"
          :value="proficiencyBonus"
          :override-value="data.overrides.proficiency_bonus"
          :min="0"
          :max="10"
          @update:override="setProficiencyOverride"
        />
        <SheetOverrideInput
          label="Пассивное восприятие"
          :value="passivePerception"
          :override-value="data.overrides.passive_perception"
          :min="0"
          :max="40"
          @update:override="setPassiveOverride"
        />
      </div>
    </section>

    <section class="card space-y-3">
      <h2 class="text-base font-semibold">Спасброски</h2>
      <div class="grid gap-1.5 sm:grid-cols-2">
        <label
          v-for="key in ABILITY_KEYS"
          :key="key"
          class="flex cursor-pointer items-center gap-2.5 rounded-control border border-line bg-surface px-2.5 py-2"
        >
          <input v-model="data.saving_throws[key]" type="checkbox" class="checkbox" />
          <span class="min-w-0 flex-1 text-sm">{{ ABILITY_LABELS[key] }}</span>
          <span class="text-sm font-semibold tabular-nums">{{ formatSigned(saveBonus(key)) }}</span>
        </label>
      </div>
    </section>

    <section class="card space-y-2">
      <h2 class="text-base font-semibold">Навыки</h2>
      <div class="space-y-1.5">
        <div
          v-for="key in SKILL_KEYS"
          :key="key"
          class="flex items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-1.5"
        >
          <span class="min-w-0 flex-1 text-sm leading-snug">{{ SKILL_LABELS[key] }}</span>
          <span class="hidden text-[11px] text-subtle sm:inline">{{ ABILITY_SHORT[SKILL_ABILITY[key]] }}</span>
          <label class="sr-only" :for="`skill-${key}`">{{ SKILL_LABELS[key] }}</label>
          <select
            :id="`skill-${key}`"
            class="input shrink-0"
            style="min-height: 34px; width: auto; padding: 4px 28px 4px 8px; font-size: 12px"
            :value="data.skills[key]"
            @change="setSkillState(key, $event)"
          >
            <option v-for="state in (['none', 'proficient', 'expertise'] as SkillState[])" :key="state" :value="state">
              {{ stateLabel(state) }}
            </option>
          </select>
          <span class="w-9 shrink-0 text-right text-sm font-semibold tabular-nums">
            {{ formatSigned(skillBonus(key)) }}
          </span>
        </div>
      </div>
    </section>
  </div>
</template>
