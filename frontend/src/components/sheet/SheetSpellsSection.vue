<script setup lang="ts">
import { computed, ref } from 'vue'

import SrdPicker from '@/components/srd/SrdPicker.vue'
import {
  ABILITY_LABELS,
  createManualSpell,
  formatSigned,
  spellEntryToSpell,
  type DndComputed,
  type DndSheet,
  type Spell,
} from '@/shared/dnd'
import type { SrdEntry } from '@/shared/srd'
import type { DndRulesetCode } from '@/shared/wizard'

const props = defineProps<{
  data: DndSheet
  computed: DndComputed | null
  rulesetCode: DndRulesetCode
}>()

const spellPickerOpen = ref(false)
const newSpellSource = ref('')

const casterClasses = computed(() =>
  props.data.classes.filter((entry) => entry.spellcasting_ability !== null),
)
const casterNames = computed(() => casterClasses.value.map((entry) => entry.name))
const spellcasting = computed(() => props.computed?.spellcasting ?? null)
const hasCast = computed(() => Boolean(spellcasting.value) || casterClasses.value.length > 0)

const defaultSource = computed(() => {
  if (newSpellSource.value && casterNames.value.includes(newSpellSource.value)) {
    return newSpellSource.value
  }
  return casterNames.value[0] ?? null
})

const slotLevels = computed(() => {
  const keys = new Set<string>()
  for (const key of Object.keys(spellcasting.value?.slots_max ?? {})) keys.add(key)
  for (const key of Object.keys(props.data.spellcasting.slots_used)) keys.add(key)
  for (const key of Object.keys(props.data.overrides.slot_max ?? {})) keys.add(key)
  return Array.from(keys).sort((a, b) => Number(a) - Number(b))
})

const pactMax = computed(() => spellcasting.value?.pact_slots_max ?? 0)
const showPact = computed(
  () =>
    pactMax.value > 0 ||
    props.data.spellcasting.pact_slots_used > 0 ||
    props.data.overrides.pact_slot_max != null,
)

function classComputed(name: string) {
  return spellcasting.value?.classes?.find((row) => row.class === name) ?? null
}

function classSaveDc(name: string): number | string {
  const override = props.data.overrides.spellcasting?.[name]?.save_dc
  if (override != null) return override
  return classComputed(name)?.save_dc ?? '—'
}

function classAttack(name: string): number | string {
  const override = props.data.overrides.spellcasting?.[name]?.attack_bonus
  if (override != null) return override
  const value = classComputed(name)?.attack_bonus
  return value == null ? '—' : formatSigned(value)
}

function classOverridden(name: string, field: 'save_dc' | 'attack_bonus'): boolean {
  return props.data.overrides.spellcasting?.[name]?.[field] != null
}

function ensureSpellcastingOverride(name: string) {
  if (!props.data.overrides.spellcasting) {
    props.data.overrides.spellcasting = {}
  }
  const map = props.data.overrides.spellcasting
  if (!map[name]) map[name] = { save_dc: null, attack_bonus: null }
  return map[name]!
}

function setClassOverride(
  name: string,
  field: 'save_dc' | 'attack_bonus',
  value: number | null,
): void {
  const row = ensureSpellcastingOverride(name)
  row[field] = value
  if (row.save_dc == null && row.attack_bonus == null) {
    delete props.data.overrides.spellcasting?.[name]
  }
}

function activateClassOverride(name: string, field: 'save_dc' | 'attack_bonus'): void {
  const row = classComputed(name)
  if (field === 'save_dc') {
    setClassOverride(name, field, row?.save_dc ?? 10)
  } else {
    setClassOverride(name, field, row?.attack_bonus ?? 0)
  }
}

function parseOverrideValue(event: Event): number | null {
  const raw = (event.target as HTMLInputElement).value
  if (raw === '') return null
  const value = Number(raw)
  return Number.isFinite(value) ? Math.round(value) : null
}

function onSaveOverrideInput(name: string, event: Event): void {
  const value = parseOverrideValue(event)
  setClassOverride(name, 'save_dc', value == null ? null : Math.min(40, Math.max(1, value)))
}

function onAttackOverrideInput(name: string, event: Event): void {
  const value = parseOverrideValue(event)
  setClassOverride(name, 'attack_bonus', value == null ? null : Math.min(30, Math.max(-10, value)))
}

function slotOverride(level: string): number | null {
  const value = props.data.overrides.slot_max?.[level]
  return value == null ? null : Number(value)
}

function setSlotOverride(level: string, value: number | null): void {
  if (value == null) {
    if (props.data.overrides.slot_max) {
      delete props.data.overrides.slot_max[level]
      if (Object.keys(props.data.overrides.slot_max).length === 0) {
        props.data.overrides.slot_max = null
      }
    }
    return
  }
  if (!props.data.overrides.slot_max) props.data.overrides.slot_max = {}
  props.data.overrides.slot_max[level] = Math.min(9, Math.max(0, Math.round(value)))
}

function onSlotOverrideInput(level: string, event: Event): void {
  const value = parseOverrideValue(event)
  setSlotOverride(level, value)
}

function activateSlotOverride(level: string, max: number): void {
  setSlotOverride(level, max)
}

function slotsMax(level: string): number {
  return spellcasting.value?.slots_max?.[level] ?? 0
}

function slotsUsed(level: string): number {
  return props.data.spellcasting.slots_used[level] ?? 0
}

function setSlotsUsed(level: string, event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  const safe = Number.isFinite(value) ? Math.min(9, Math.max(0, Math.round(value))) : 0
  if (safe === 0) delete props.data.spellcasting.slots_used[level]
  else props.data.spellcasting.slots_used[level] = safe
}

function setPactOverride(value: number | null): void {
  props.data.overrides.pact_slot_max =
    value == null ? null : Math.min(9, Math.max(0, Math.round(value)))
}

function activatePactOverride(): void {
  setPactOverride(pactMax.value)
}

function setPactUsed(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  props.data.spellcasting.pact_slots_used = Number.isFinite(value)
    ? Math.min(99, Math.max(0, Math.round(value)))
    : 0
}

function openSpellPicker(): void {
  spellPickerOpen.value = true
}

function onSpellPicked(entry: SrdEntry): void {
  props.data.spellcasting.spells.push(spellEntryToSpell(entry, defaultSource.value))
  spellPickerOpen.value = false
}

function addManualSpell(): void {
  const spell = createManualSpell()
  spell.source_class = defaultSource.value
  props.data.spellcasting.spells.push(spell)
}

function removeSpell(index: number): void {
  props.data.spellcasting.spells.splice(index, 1)
}

function setSpellSource(spell: Spell, event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  spell.source_class = value || null
}

function levelLabel(level: number): string {
  return level <= 0 ? 'Заговор' : `${level} круг`
}
</script>

<template>
  <div class="space-y-4">
    <section class="card space-y-3">
      <h2 class="text-base font-semibold">Заклинания</h2>
      <p v-if="!hasCast" class="text-sm text-muted">
        Добавьте класс с заклинательной способностью в разделе «Классы», чтобы рассчитывать
        Сл спасброска, бонус атаки и ячейки заклинаний.
      </p>
      <div v-else class="space-y-3">
        <div class="space-y-2">
          <div
            v-for="entry in casterClasses"
            :key="entry.name"
            class="rounded-control border border-line bg-surface p-3"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <p class="text-sm font-semibold">{{ entry.name }}</p>
              <span class="text-xs text-muted">
                {{ entry.spellcasting_ability ? ABILITY_LABELS[entry.spellcasting_ability] : '' }}
              </span>
            </div>
            <div class="mt-2 grid gap-2 sm:grid-cols-2">
              <div class="rounded-control border border-line bg-raised px-2.5 py-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[11px] font-semibold text-muted">Сл спасброска</span>
                  <span
                    v-if="classOverridden(entry.name, 'save_dc')"
                    class="rounded-chip border border-warning-line bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning"
                  >
                    вручную
                  </span>
                </div>
                <div v-if="classOverridden(entry.name, 'save_dc')" class="mt-1 flex items-center gap-1.5">
                  <input
                    type="number"
                    class="input"
                    style="min-height: 34px; padding: 4px 6px"
                    min="1"
                    max="40"
                    :value="data.overrides.spellcasting?.[entry.name]?.save_dc"
                    :aria-label="`Сл спасброска ${entry.name}`"
                    @input="onSaveOverrideInput(entry.name, $event)"
                  />
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    aria-label="Сбросить Сл"
                    @click="setClassOverride(entry.name, 'save_dc', null)"
                  >
                    ↺
                  </button>
                </div>
                <div v-else class="mt-1 flex items-center justify-between gap-2">
                  <span class="text-lg font-semibold tabular-nums">{{ classSaveDc(entry.name) }}</span>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    @click="activateClassOverride(entry.name, 'save_dc')"
                  >
                    Изменить
                  </button>
                </div>
              </div>
              <div class="rounded-control border border-line bg-raised px-2.5 py-1.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[11px] font-semibold text-muted">Бонус атаки</span>
                  <span
                    v-if="classOverridden(entry.name, 'attack_bonus')"
                    class="rounded-chip border border-warning-line bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning"
                  >
                    вручную
                  </span>
                </div>
                <div v-if="classOverridden(entry.name, 'attack_bonus')" class="mt-1 flex items-center gap-1.5">
                  <input
                    type="number"
                    class="input"
                    style="min-height: 34px; padding: 4px 6px"
                    min="-10"
                    max="30"
                    :value="data.overrides.spellcasting?.[entry.name]?.attack_bonus"
                    :aria-label="`Бонус атаки ${entry.name}`"
                    @input="onAttackOverrideInput(entry.name, $event)"
                  />
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    aria-label="Сбросить бонус атаки"
                    @click="setClassOverride(entry.name, 'attack_bonus', null)"
                  >
                    ↺
                  </button>
                </div>
                <div v-else class="mt-1 flex items-center justify-between gap-2">
                  <span class="text-lg font-semibold tabular-nums">{{ classAttack(entry.name) }}</span>
                  <button
                    type="button"
                    class="btn btn-ghost btn-sm"
                    @click="activateClassOverride(entry.name, 'attack_bonus')"
                  >
                    Изменить
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div v-if="slotLevels.length || showPact" class="space-y-2">
          <p class="text-[11px] font-semibold uppercase tracking-wide text-muted">Ячейки заклинаний</p>
          <div
            v-for="level in slotLevels"
            :key="level"
            class="flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-2"
          >
            <span class="min-w-14 text-sm font-semibold">{{ level }} круг</span>
            <div class="flex items-center gap-1.5">
              <span class="text-xs text-muted">макс.</span>
              <template v-if="slotOverride(level) !== null">
                <span
                  class="rounded-chip border border-warning-line bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning"
                >
                  вручную
                </span>
                <input
                  type="number"
                  class="input w-16"
                  style="min-height: 34px; padding: 4px 6px"
                  min="0"
                  max="9"
                  :value="slotOverride(level)"
                  :aria-label="`Максимум ячеек ${level} круга`"
                  @input="onSlotOverrideInput(level, $event)"
                />
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  aria-label="Сбросить максимум ячеек"
                  @click="setSlotOverride(level, null)"
                >
                  ↺
                </button>
              </template>
              <template v-else>
                <span class="min-w-5 text-center text-sm font-semibold tabular-nums">
                  {{ slotsMax(level) }}
                </span>
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  @click="activateSlotOverride(level, slotsMax(level))"
                >
                  Изменить
                </button>
              </template>
            </div>
            <div class="ml-auto flex items-center gap-1.5">
              <label class="text-xs text-muted" :for="`slots-used-${level}`">использовано</label>
              <input
                :id="`slots-used-${level}`"
                type="number"
                class="input w-20"
                style="min-height: 34px; padding: 4px 6px"
                min="0"
                max="9"
                :value="slotsUsed(level)"
                @input="setSlotsUsed(level, $event)"
              />
            </div>
          </div>

          <div
            v-if="showPact"
            class="flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-2"
          >
            <span class="min-w-24 text-sm font-semibold">
              Договор <span class="text-xs font-normal text-muted">({{ spellcasting?.pact_slot_level ?? 1 }} круг)</span>
            </span>
            <div class="flex items-center gap-1.5">
              <span class="text-xs text-muted">макс.</span>
              <template v-if="data.overrides.pact_slot_max != null">
                <span
                  class="rounded-chip border border-warning-line bg-warning-soft px-1.5 py-0.5 text-[10px] font-bold uppercase text-warning"
                >
                  вручную
                </span>
                <input
                  type="number"
                  class="input w-16"
                  style="min-height: 34px; padding: 4px 6px"
                  min="0"
                  max="9"
                  :value="data.overrides.pact_slot_max"
                  aria-label="Максимум ячеек договора"
                  @input="setPactOverride(parseOverrideValue($event))"
                />
                <button
                  type="button"
                  class="btn btn-ghost btn-sm"
                  aria-label="Сбросить максимум ячеек договора"
                  @click="setPactOverride(null)"
                >
                  ↺
                </button>
              </template>
              <template v-else>
                <span class="min-w-5 text-center text-sm font-semibold tabular-nums">{{ pactMax }}</span>
                <button type="button" class="btn btn-ghost btn-sm" @click="activatePactOverride">
                  Изменить
                </button>
              </template>
            </div>
            <div class="ml-auto flex items-center gap-1.5">
              <label class="text-xs text-muted" for="pact-slots-used">использовано</label>
              <input
                id="pact-slots-used"
                type="number"
                class="input w-20"
                style="min-height: 34px; padding: 4px 6px"
                min="0"
                :value="data.spellcasting.pact_slots_used"
                @input="setPactUsed"
              />
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-semibold">Список заклинаний</h2>
        <div class="flex flex-wrap items-center gap-1.5">
          <select
            v-if="casterNames.length"
            v-model="newSpellSource"
            class="input"
            style="min-height: 36px; width: auto; padding: 4px 28px 4px 8px; font-size: 12px"
            aria-label="Класс для нового заклинания"
          >
            <option v-for="name in casterNames" :key="name" :value="name">{{ name }}</option>
          </select>
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :disabled="!casterNames.length"
            @click="openSpellPicker"
          >
            + Из SRD
          </button>
          <button type="button" class="btn btn-ghost btn-sm" @click="addManualSpell">
            + Вручную
          </button>
        </div>
      </div>
      <p v-if="data.spellcasting.spells.length === 0" class="text-sm text-muted">
        Заклинаний пока нет.
      </p>

      <div
        v-for="(spell, index) in data.spellcasting.spells"
        :key="spell.id"
        class="space-y-2.5 rounded-control border border-line bg-surface p-3"
      >
        <div class="flex items-start gap-2">
          <input
            v-model="spell.name"
            class="input min-w-0 flex-1"
            style="min-height: 38px; padding: 6px 9px"
            maxlength="100"
            placeholder="Название заклинания"
            aria-label="Название заклинания"
          />
          <span
            v-if="spell.ref"
            class="mt-1.5 rounded-chip border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold text-accent"
          >
            SRD
          </span>
          <button
            type="button"
            class="btn btn-ghost btn-sm shrink-0"
            :aria-label="`Удалить заклинание ${spell.name}`"
            @click="removeSpell(index)"
          >
            ✕
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Круг</label>
            <input
              v-model.number="spell.level"
              type="number"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              min="0"
              max="9"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Школа</label>
            <input
              v-model="spell.school"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              maxlength="100"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Класс-источник</label>
            <select
              class="input"
              style="min-height: 38px; padding: 6px 26px 6px 8px"
              :value="spell.source_class ?? ''"
              @change="setSpellSource(spell, $event)"
            >
              <option value="">—</option>
              <option v-for="name in casterNames" :key="name" :value="name">{{ name }}</option>
            </select>
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Время накладывания</label>
            <input
              v-model="spell.casting_time"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              maxlength="100"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Дистанция</label>
            <input
              v-model="spell.range"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              maxlength="100"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Компоненты</label>
            <input
              v-model="spell.components"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              maxlength="100"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Длительность</label>
            <input
              v-model="spell.duration"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              maxlength="100"
            />
          </div>
          <div class="flex flex-wrap items-end gap-2 pb-1">
            <label class="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
              <input v-model="spell.prepared" type="checkbox" class="checkbox" />
              Подготовлено
            </label>
            <label class="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
              <input v-model="spell.always_prepared" type="checkbox" class="checkbox" />
              Всегда
            </label>
          </div>
        </div>
        <div class="flex flex-wrap gap-3">
          <label class="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
            <input v-model="spell.concentration" type="checkbox" class="checkbox" />
            Концентрация
          </label>
          <label class="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
            <input v-model="spell.ritual" type="checkbox" class="checkbox" />
            Ритуал
          </label>
          <span class="text-xs text-muted">{{ levelLabel(spell.level) }}</span>
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Описание</label>
          <textarea v-model="spell.description" class="input" rows="2" maxlength="4000"></textarea>
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Заметки</label>
          <input v-model="spell.notes" class="input" style="min-height: 38px; padding: 6px 8px" maxlength="1000" />
        </div>
      </div>
    </section>

    <SrdPicker
      v-if="spellPickerOpen"
      :open="true"
      :ruleset-code="rulesetCode"
      :kinds="['spell']"
      title="Добавить заклинание из SRD"
      initial-kind="spell"
      @close="spellPickerOpen = false"
      @select="onSpellPicked"
    />
  </div>
</template>
