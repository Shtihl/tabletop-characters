<script setup lang="ts">
import { computed, ref } from 'vue'

import SrdPicker from '@/components/srd/SrdPicker.vue'
import SheetOverrideInput from '@/components/sheet/SheetOverrideInput.vue'
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  HIT_DIE_KEYS,
  HIT_DIE_SIDES,
  createManualAttack,
  equipmentEntryToAttack,
  formatSigned,
  type AbilityKey,
  type Attack,
  type DndComputed,
  type DndSheet,
  type HitDieKey,
} from '@/shared/dnd'
import type { SrdEntry } from '@/shared/srd'
import type { DndRulesetCode } from '@/shared/wizard'

const props = defineProps<{
  data: DndSheet
  computed: DndComputed | null
  rulesetCode: DndRulesetCode
}>()

const attackPickerOpen = ref(false)

const ac = computed(() => props.computed?.armor_class ?? 10)
const initiative = computed(() => props.computed?.initiative ?? 0)
const speed = computed(() => props.computed?.speed ?? 0)
const maxHp = computed(() => props.computed?.hp?.max ?? 0)
const hitDice = computed<Record<HitDieKey, number>>(
  () => props.computed?.hit_dice ?? { d6: 0, d8: 0, d10: 0, d12: 0 },
)

const activeHitDice = computed(() =>
  HIT_DIE_KEYS.filter((die) => (hitDice.value[die] ?? 0) > 0),
)

function setAcOverride(value: number | null): void {
  props.data.overrides.armor_class = value
}
function setInitiativeOverride(value: number | null): void {
  props.data.overrides.initiative = value
}
function setSpeedOverride(value: number | null): void {
  props.data.overrides.speed = value
}
function setHpOverride(value: number | null): void {
  props.data.overrides.max_hp = value
}

function attackComputed(attack: Attack) {
  return props.computed?.attacks?.find((row) => row.id === attack.id) ?? null
}

function setHitDice(die: HitDieKey, event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  const max = hitDice.value[die] ?? 0
  const safe = Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : 0
  if (safe === 0) delete props.data.combat.hit_dice_remaining[die]
  else props.data.combat.hit_dice_remaining[die] = safe
}

function hitDiceRemaining(die: HitDieKey): number {
  return props.data.combat.hit_dice_remaining[die] ?? hitDice.value[die] ?? 0
}

function addManualAttack(): void {
  props.data.attacks.push(createManualAttack())
}

function onAttackPicked(entry: SrdEntry): void {
  props.data.attacks.push(equipmentEntryToAttack(entry, props.data.abilities))
  attackPickerOpen.value = false
}

function removeAttack(index: number): void {
  props.data.attacks.splice(index, 1)
}

function setAttackAbility(attack: Attack, event: Event): void {
  const raw = (event.target as HTMLSelectElement).value
  attack.ability = raw === '' ? null : (raw as AbilityKey)
}

function setProperties(attack: Attack, event: Event): void {
  attack.properties = (event.target as HTMLInputElement).value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 30)
}

function setCurrentHp(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  props.data.combat.current_hp = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
}

function setTempHp(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  props.data.combat.temp_hp = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
}

function setDeathSave(kind: 'successes' | 'failures', event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  props.data.combat.death_saves[kind] = Number.isFinite(value)
    ? Math.min(3, Math.max(0, Math.round(value)))
    : 0
}
</script>

<template>
  <div class="space-y-4">
    <section class="card space-y-3">
      <h2 class="text-base font-semibold">Бой</h2>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <SheetOverrideInput
          label="Класс брони"
          :value="ac"
          :override-value="data.overrides.armor_class"
          :min="1"
          :max="40"
          @update:override="setAcOverride"
        />
        <SheetOverrideInput
          label="Инициатива"
          :value="formatSigned(initiative)"
          :override-value="data.overrides.initiative"
          :min="-20"
          :max="20"
          @update:override="setInitiativeOverride"
        />
        <SheetOverrideInput
          label="Скорость"
          :value="speed"
          suffix=" фт."
          :override-value="data.overrides.speed"
          :min="0"
          :max="200"
          @update:override="setSpeedOverride"
        />
        <SheetOverrideInput
          label="Макс. HP"
          :value="maxHp"
          :override-value="data.overrides.max_hp"
          :min="1"
          :max="1000"
          @update:override="setHpOverride"
        />
      </div>

      <div class="grid gap-2 sm:grid-cols-2">
        <div class="field">
          <label class="text-[11px] font-semibold text-muted" for="sheet-current-hp">
            Текущие HP
          </label>
          <input
            id="sheet-current-hp"
            type="number"
            class="input"
            min="0"
            :value="data.combat.current_hp"
            @input="setCurrentHp"
          />
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted" for="sheet-temp-hp">
            Временные HP
          </label>
          <input
            id="sheet-temp-hp"
            type="number"
            class="input"
            min="0"
            :value="data.combat.temp_hp"
            @input="setTempHp"
          />
        </div>
      </div>

      <div v-if="activeHitDice.length" class="space-y-1.5">
        <p class="text-[11px] font-semibold text-muted">Кости хитов (осталось)</p>
        <div class="grid gap-2 sm:grid-cols-2">
          <div
            v-for="die in activeHitDice"
            :key="die"
            class="flex items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-1.5"
          >
            <span class="min-w-0 flex-1 text-sm font-semibold">{{ die }}</span>
            <span class="text-xs text-muted">из {{ hitDice[die] }}</span>
            <input
              type="number"
              class="input w-20"
              style="min-height: 34px; padding: 4px 6px"
              min="0"
              :max="hitDice[die]"
              :value="hitDiceRemaining(die)"
              :aria-label="`Осталось костей ${die}`"
              @input="setHitDice(die, $event)"
            />
          </div>
        </div>
      </div>
      <p v-else class="text-xs text-muted">
        Кости хитов появятся после добавления класса. Доступные типы: {{ HIT_DIE_SIDES.d6 }}, {{ HIT_DIE_SIDES.d8 }}, {{ HIT_DIE_SIDES.d10 }}, {{ HIT_DIE_SIDES.d12 }}.
      </p>

      <div class="grid gap-2 sm:grid-cols-2">
        <div class="field">
          <label class="text-[11px] font-semibold text-muted" for="death-successes">
            Спасброски от смерти: успехи
          </label>
          <input
            id="death-successes"
            type="number"
            class="input"
            min="0"
            max="3"
            :value="data.combat.death_saves.successes"
            @input="setDeathSave('successes', $event)"
          />
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted" for="death-failures">
            Спасброски от смерти: провалы
          </label>
          <input
            id="death-failures"
            type="number"
            class="input"
            min="0"
            max="3"
            :value="data.combat.death_saves.failures"
            @input="setDeathSave('failures', $event)"
          />
        </div>
      </div>
    </section>

    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-semibold">Атаки</h2>
        <div class="flex flex-wrap gap-1.5">
          <button type="button" class="btn btn-secondary btn-sm" @click="attackPickerOpen = true">
            + Из SRD
          </button>
          <button type="button" class="btn btn-ghost btn-sm" @click="addManualAttack">
            + Вручную
          </button>
        </div>
      </div>
      <p v-if="data.attacks.length === 0" class="text-sm text-muted">
        Атак пока нет. Добавьте оружие из SRD — бонус атаки и урон рассчитаются автоматически.
      </p>

      <div
        v-for="(attack, index) in data.attacks"
        :key="attack.id"
        class="space-y-2.5 rounded-control border border-line bg-surface p-3"
      >
        <div class="flex items-start gap-2">
          <input
            v-model="attack.name"
            class="input min-w-0 flex-1"
            style="min-height: 38px; padding: 6px 9px"
            maxlength="100"
            placeholder="Название атаки"
            aria-label="Название атаки"
          />
          <span
            v-if="attack.ref"
            class="mt-1.5 rounded-chip border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold text-accent"
          >
            SRD
          </span>
          <button
            type="button"
            class="btn btn-ghost btn-sm shrink-0"
            :aria-label="`Удалить атаку ${attack.name}`"
            @click="removeAttack(index)"
          >
            ✕
          </button>
        </div>

        <div
          v-if="attackComputed(attack)"
          class="flex flex-wrap gap-2 text-xs font-semibold"
        >
          <span class="rounded-chip border border-line bg-raised px-2 py-0.5">
            Атака {{ formatSigned(attackComputed(attack)!.attack_bonus) }}
          </span>
          <span class="rounded-chip border border-line bg-raised px-2 py-0.5">
            Урон {{ attackComputed(attack)!.damage || '—' }}
          </span>
          <span
            v-if="attackComputed(attack)!.versatile_damage"
            class="rounded-chip border border-line bg-raised px-2 py-0.5"
          >
            Универсальный {{ attackComputed(attack)!.versatile_damage }}
          </span>
        </div>

        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Характеристика</label>
            <select
              class="input"
              style="min-height: 38px; padding: 6px 26px 6px 8px"
              :value="attack.ability ?? ''"
              @change="setAttackAbility(attack, $event)"
            >
              <option value="">—</option>
              <option v-for="key in ABILITY_KEYS" :key="key" :value="key">
                {{ ABILITY_LABELS[key] }}
              </option>
            </select>
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Кость урона</label>
            <input
              v-model="attack.damage_dice"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              maxlength="20"
              placeholder="1d8"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Бонус урона</label>
            <input
              v-model.number="attack.damage_bonus"
              type="number"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              min="-20"
              max="20"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Магический бонус</label>
            <input
              v-model.number="attack.magic_bonus"
              type="number"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              min="-5"
              max="10"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Тип урона</label>
            <input
              v-model="attack.damage_type"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              maxlength="50"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Универсальная кость</label>
            <input
              v-model="attack.versatile_dice"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              maxlength="20"
              placeholder="1d10"
            />
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <label class="flex cursor-pointer items-center gap-2 text-xs font-semibold">
            <input v-model="attack.proficient" type="checkbox" class="checkbox" />
            Владение
          </label>
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Свойства (через запятую)</label>
          <input
            class="input"
            style="min-height: 38px; padding: 6px 8px"
            :value="attack.properties.join(', ')"
            placeholder="Finesse, Light"
            @change="setProperties(attack, $event)"
          />
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Заметки</label>
          <input
            v-model="attack.notes"
            class="input"
            style="min-height: 38px; padding: 6px 8px"
            maxlength="1000"
          />
        </div>
      </div>
    </section>

    <SrdPicker
      v-if="attackPickerOpen"
      :open="true"
      :ruleset-code="rulesetCode"
      :kinds="['equipment']"
      title="Добавить оружие из SRD"
      @close="attackPickerOpen = false"
      @select="onAttackPicked"
    />
  </div>
</template>
