<script setup lang="ts">
import { computed, ref } from 'vue'

import BaseDialog from '@/components/BaseDialog.vue'
import SrdPicker from '@/components/srd/SrdPicker.vue'
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  AVATAR_PALETTE,
  HIT_DIE_KEYS,
  SKILL_KEYS,
  ZERO_BONUSES,
  createManualClass,
  type AbilityBonuses,
  type AbilityKey,
  type Background,
  type ClassEntry,
  type DndSheet,
  type Species,
} from '@/shared/dnd'
import {
  type SrdEntry,
  type SrdBackgroundData,
  type SrdClassData,
  type SrdKind,
  type SrdSpeciesData,
  type SrdSubspeciesData,
} from '@/shared/srd'
import type { DndRulesetCode } from '@/shared/wizard'

const props = defineProps<{
  data: DndSheet
  rulesetCode: DndRulesetCode
}>()

const classPickerOpen = ref(false)
const speciesPickerOpen = ref(false)
const backgroundPickerOpen = ref(false)
const removeIndex = ref<number | null>(null)

const speciesKinds: SrdKind[] = ['species', 'subspecies']
const classKinds: SrdKind[] = ['class']

const is2014 = computed(() => props.rulesetCode === 'dnd5e-2014')

const isEmptySheet = computed(() => {
  const d = props.data
  return (
    d.classes.length === 0 &&
    d.species === null &&
    d.background === null &&
    d.inventory.length === 0 &&
    d.attacks.length === 0 &&
    d.spellcasting.spells.length === 0 &&
    d.features.length === 0
  )
})

const backgroundBonusSum = computed(() => {
  const b = props.data.background
  if (!b) return 0
  return ABILITY_KEYS.reduce((sum, key) => sum + Number(b.ability_bonuses[key] ?? 0), 0)
})

function newClassEntry(entry: SrdEntry): ClassEntry {
  const cd = entry.data as SrdClassData
  const sc = cd.spellcasting
  return {
    ref: entry.ref,
    name: entry.name,
    level: 1,
    hit_die: cd.hit_die,
    subclass: null,
    weapon_mastery: [],
    spellcasting_ability:
      sc &&
      sc.type !== 'none' &&
      (sc.ability === 'int' || sc.ability === 'wis' || sc.ability === 'cha')
        ? sc.ability
        : null,
    notes: '',
  }
}

function onClassSelected(entry: SrdEntry): void {
  props.data.classes.push(newClassEntry(entry))
  classPickerOpen.value = false
}

function addManualClass(): void {
  props.data.classes.push(createManualClass())
  classPickerOpen.value = false
}

function askRemoveClass(index: number): void {
  removeIndex.value = index
}

function confirmRemoveClass(): void {
  if (removeIndex.value !== null) props.data.classes.splice(removeIndex.value, 1)
  removeIndex.value = null
}

function addSubclass(entry: ClassEntry): void {
  if (props.rulesetCode === 'dnd5e-2024' && entry.level < 3) return
  entry.subclass = { ref: null, name: 'Подкласс' }
}

function removeSubclass(entry: ClassEntry): void {
  entry.subclass = null
}

function speciesBonusesFromData(raw: Partial<Record<AbilityKey, number>> | undefined): AbilityBonuses {
  const bonuses = { ...ZERO_BONUSES }
  if (!is2014.value) return bonuses
  for (const key of ABILITY_KEYS) bonuses[key] = Number(raw?.[key] ?? 0)
  return bonuses
}

function onSpeciesSelected(entry: SrdEntry): void {
  if (entry.kind === 'species') {
    const d = entry.data as SrdSpeciesData
    const size: Species['size'] =
      d.size === 'Small' || d.size === 'Medium' ? d.size : ''
    const traits = Array.isArray(d.traits) ? d.traits.map((trait) => trait.name) : []
    const notes = props.data.species?.notes ?? ''
    props.data.species = {
      ref: entry.ref,
      name: entry.name,
      lineage: '',
      size,
      speed: Number(d.speed ?? 0) || 0,
      ability_bonuses: speciesBonusesFromData(d.ability_bonuses),
      traits: traits.slice(0, 50),
      notes,
    }
  } else {
    const d = entry.data as SrdSubspeciesData
    const existing = props.data.species
    const traits = Array.isArray(d.traits) ? d.traits.map((trait) => trait.name) : []
    if (existing) {
      existing.lineage = entry.name
      for (const trait of traits) {
        if (!existing.traits.includes(trait) && existing.traits.length < 50) {
          existing.traits.push(trait)
        }
      }
      if (is2014.value && d.ability_bonuses) {
        for (const key of ABILITY_KEYS) {
          existing.ability_bonuses[key] = Math.min(
            10,
            Math.max(
              -10,
              Number(existing.ability_bonuses[key] ?? 0) + Number(d.ability_bonuses[key] ?? 0),
            ),
          )
        }
      }
    } else {
      props.data.species = {
        ref: null,
        name: d.species_name || d.species_slug || 'Вид',
        lineage: entry.name,
        size: '',
        speed: 0,
        ability_bonuses: speciesBonusesFromData(d.ability_bonuses),
        traits: traits.slice(0, 50),
        notes: '',
      }
    }
  }
  speciesPickerOpen.value = false
}

function setSpeciesBonus(key: AbilityKey, event: Event): void {
  const species = props.data.species
  if (!species) return
  const value = Number((event.target as HTMLInputElement).value)
  species.ability_bonuses[key] = Number.isFinite(value)
    ? Math.min(10, Math.max(-10, Math.round(value)))
    : 0
}

function onTraitsInput(event: Event): void {
  const species = props.data.species
  if (!species) return
  const lines = (event.target as HTMLTextAreaElement).value
    .split(/\r?\n/)
    .map((line) => line.trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 50)
  species.traits = lines
}

function onSpeciesSize(event: Event): void {
  const species = props.data.species
  if (!species) return
  const value = (event.target as HTMLSelectElement).value
  species.size = value === 'Small' || value === 'Medium' ? value : ''
}

function defaultBackgroundBonuses(keys: AbilityKey[]): AbilityBonuses {
  const bonuses = { ...ZERO_BONUSES }
  if (!is2014.value) {
    if (keys[0]) bonuses[keys[0]] = 2
    if (keys[1]) bonuses[keys[1]] = 1
  }
  return bonuses
}

function cleanTool(value: string): string {
  return value.replace(/^Tool:\s*/i, '').trim()
}

function onBackgroundSelected(entry: SrdEntry): void {
  const d = entry.data as SrdBackgroundData
  const keys = (d.ability_scores ?? []).filter((key): key is AbilityKey =>
    (ABILITY_KEYS as string[]).includes(key),
  )
  const skills = (d.skill_proficiencies ?? []).filter((skill) =>
    (SKILL_KEYS as string[]).includes(skill),
  )
  const tools = (d.tool_proficiencies ?? []).map(cleanTool).filter(Boolean)
  const firstOption = d.equipment?.groups?.[0]?.options?.[0]?.key ?? null
  const equipmentOption: Background['equipment_option'] =
    !is2014.value && firstOption && ['A', 'B', 'C'].includes(firstOption)
      ? (firstOption as 'A' | 'B' | 'C')
      : null
  props.data.background = {
    ref: entry.ref,
    name: entry.name,
    origin_feat: !is2014.value ? d.origin_feat || null : null,
    ability_bonuses: defaultBackgroundBonuses(keys),
    skill_proficiencies: skills,
    tool_proficiencies: tools,
    equipment_option: equipmentOption,
    equipment_notes: props.data.background?.equipment_notes ?? '',
    notes: props.data.background?.notes ?? '',
  }
  backgroundPickerOpen.value = false
}

function toggleBackgroundSkill(skill: string): void {
  const bg = props.data.background
  if (!bg) return
  const index = bg.skill_proficiencies.indexOf(skill)
  if (index >= 0) bg.skill_proficiencies.splice(index, 1)
  else bg.skill_proficiencies.push(skill)
}

function setBackgroundBonus(key: AbilityKey, event: Event): void {
  const bg = props.data.background
  if (!bg) return
  const value = Number((event.target as HTMLInputElement).value)
  bg.ability_bonuses[key] = Number.isFinite(value)
    ? Math.min(2, Math.max(0, Math.round(value)))
    : 0
}

function onToolsInput(event: Event): void {
  const bg = props.data.background
  if (!bg) return
  bg.tool_proficiencies = (event.target as HTMLTextAreaElement).value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 50)
}
</script>

<template>
  <div class="space-y-4">
    <section v-if="isEmptySheet" class="card border-accent/40">
      <h2 class="text-base font-semibold">Лист пока пуст</h2>
      <p class="mt-1 text-sm text-muted">
        Начните с класса, вида и предыстории — их можно выбрать из SRD или заполнить вручную.
      </p>
      <div class="mt-3 flex flex-wrap gap-2">
        <button type="button" class="btn btn-primary btn-sm" @click="classPickerOpen = true">
          Добавить из SRD
        </button>
        <button type="button" class="btn btn-secondary btn-sm" @click="addManualClass">
          Заполнить вручную
        </button>
      </div>
    </section>

    <section class="card space-y-3">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-base font-semibold">Персонаж</h2>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-xs font-semibold text-muted">Цвет аватара</span>
        <button
          v-for="color in AVATAR_PALETTE"
          :key="color"
          type="button"
          class="h-7 w-7 rounded-full border-2"
          :class="data.avatar_color === color ? 'border-ink' : 'border-transparent'"
          :style="{ backgroundColor: color }"
          :aria-label="`Цвет аватара ${color}`"
          :aria-pressed="data.avatar_color === color"
          @click="data.avatar_color = color"
        ></button>
      </div>
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="field">
          <label class="label" for="sheet-alignment">Мировоззрение</label>
          <input
            id="sheet-alignment"
            v-model="data.alignment"
            class="input"
            maxlength="100"
            placeholder="Например, нейтрально-добрый"
          />
        </div>
        <div class="field">
          <label class="label" for="sheet-xp">Опыт (XP)</label>
          <input
            id="sheet-xp"
            v-model.number="data.xp"
            type="number"
            class="input"
            min="0"
          />
        </div>
      </div>
    </section>

    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-semibold">Классы и уровни</h2>
        <div class="flex flex-wrap gap-1.5">
          <button type="button" class="btn btn-secondary btn-sm" @click="classPickerOpen = true">
            + Из SRD
          </button>
          <button type="button" class="btn btn-ghost btn-sm" @click="addManualClass">
            + Вручную
          </button>
        </div>
      </div>
      <p v-if="data.classes.length === 0" class="text-sm text-muted">
        Класс ещё не добавлен. Мультикласс и уровни выше первого добавляются здесь.
      </p>

      <div
        v-for="(entry, index) in data.classes"
        :key="index"
        class="space-y-2.5 rounded-control border border-line bg-surface p-3"
      >
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1 space-y-2">
            <div class="flex flex-wrap items-center gap-2">
              <input
                v-model="entry.name"
                class="input min-w-0 flex-1"
                style="min-height: 38px; padding: 6px 9px"
                maxlength="100"
                aria-label="Название класса"
              />
              <span
                v-if="entry.ref"
                class="rounded-chip border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold text-accent"
              >
                SRD
              </span>
            </div>
            <div class="grid grid-cols-3 gap-2">
              <div class="field">
                <label class="text-[11px] font-semibold text-muted">Уровень</label>
                <input
                  v-model.number="entry.level"
                  type="number"
                  class="input"
                  style="min-height: 38px; padding: 6px 8px"
                  min="1"
                  max="20"
                />
              </div>
              <div class="field">
                <label class="text-[11px] font-semibold text-muted">Кость хитов</label>
                <select
                  v-model="entry.hit_die"
                  class="input"
                  style="min-height: 38px; padding: 6px 26px 6px 8px"
                >
                  <option v-for="die in HIT_DIE_KEYS" :key="die" :value="die">{{ die }}</option>
                </select>
              </div>
              <div class="field">
                <label class="text-[11px] font-semibold text-muted">Заклинания</label>
                <select
                  v-model="entry.spellcasting_ability"
                  class="input"
                  style="min-height: 38px; padding: 6px 26px 6px 8px"
                >
                  <option :value="null">—</option>
                  <option value="int">ИНТ</option>
                  <option value="wis">МДР</option>
                  <option value="cha">ХАР</option>
                </select>
              </div>
            </div>
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-sm shrink-0"
            :aria-label="`Удалить класс ${entry.name}`"
            @click="askRemoveClass(index)"
          >
            ✕
          </button>
        </div>

        <div class="space-y-1.5">
          <template v-if="entry.subclass">
            <label class="text-[11px] font-semibold text-muted">Подкласс</label>
            <div class="flex gap-2">
              <input
                v-model="entry.subclass.name"
                class="input"
                style="min-height: 38px; padding: 6px 9px"
                maxlength="100"
                placeholder="Название подкласса"
              />
              <button
                type="button"
                class="btn btn-ghost btn-sm shrink-0"
                @click="removeSubclass(entry)"
              >
                Убрать
              </button>
            </div>
          </template>
          <template v-else>
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              :disabled="rulesetCode === 'dnd5e-2024' && entry.level < 3"
              @click="addSubclass(entry)"
            >
              + Подкласс
            </button>
            <p
              v-if="rulesetCode === 'dnd5e-2024' && entry.level < 3"
              class="field-hint"
            >
              В D&D 2024 подкласс доступен с 3 уровня класса.
            </p>
          </template>
        </div>

        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Заметки класса</label>
          <input
            v-model="entry.notes"
            class="input"
            style="min-height: 38px; padding: 6px 9px"
            maxlength="2000"
            placeholder="Архетип, особенности, договор…"
          />
        </div>
      </div>
    </section>

    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-semibold">Вид</h2>
        <button type="button" class="btn btn-secondary btn-sm" @click="speciesPickerOpen = true">
          Из SRD
        </button>
      </div>
      <p v-if="!data.species" class="text-sm text-muted">Вид не выбран.</p>
      <template v-else>
        <div class="grid gap-2 sm:grid-cols-2">
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Название вида</label>
            <input v-model="data.species.name" class="input" maxlength="100" />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Линия / подраса</label>
            <input v-model="data.species.lineage" class="input" maxlength="100" />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Размер</label>
            <select
              class="input"
              :value="data.species.size"
              @change="onSpeciesSize"
            >
              <option value="">—</option>
              <option value="Small">Маленький</option>
              <option value="Medium">Средний</option>
            </select>
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Скорость, фт.</label>
            <input
              v-model.number="data.species.speed"
              type="number"
              class="input"
              min="0"
              max="200"
            />
          </div>
        </div>
        <div v-if="is2014" class="space-y-1.5">
          <p class="text-[11px] font-semibold text-muted">Бонусы характеристик вида (2014)</p>
          <div class="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <div v-for="key in ABILITY_KEYS" :key="key" class="field">
              <label class="text-[11px] text-muted">{{ ABILITY_LABELS[key] }}</label>
              <input
                type="number"
                class="input"
                style="min-height: 38px; padding: 6px 6px"
                :value="data.species.ability_bonuses[key]"
                min="-10"
                max="10"
                @input="setSpeciesBonus(key, $event)"
              />
            </div>
          </div>
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Черты вида (по одной в строке)</label>
          <textarea
            class="input"
            rows="3"
            :value="data.species.traits.join('\n')"
            @change="onTraitsInput"
          ></textarea>
        </div>
      </template>
    </section>

    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-semibold">Предыстория</h2>
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          @click="backgroundPickerOpen = true"
        >
          Из SRD
        </button>
      </div>
      <p v-if="!data.background" class="text-sm text-muted">Предыстория не выбрана.</p>
      <template v-else>
        <div class="grid gap-2 sm:grid-cols-2">
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Название</label>
            <input v-model="data.background.name" class="input" maxlength="100" />
          </div>
          <div v-if="!is2014" class="field">
            <label class="text-[11px] font-semibold text-muted">Черта происхождения</label>
            <input v-model="data.background.origin_feat" class="input" maxlength="100" />
          </div>
          <div v-if="!is2014" class="field">
            <label class="text-[11px] font-semibold text-muted">Вариант снаряжения</label>
            <select v-model="data.background.equipment_option" class="input">
              <option :value="null">Не выбран</option>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
              <option value="manual">Вручную</option>
            </select>
          </div>
        </div>
        <div v-if="!is2014" class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <p class="text-[11px] font-semibold text-muted">Бонусы характеристик (+2/+1 или +1/+1/+1)</p>
            <span
              class="text-[11px] font-semibold"
              :class="backgroundBonusSum > 3 ? 'text-danger' : 'text-muted'"
            >
              Сумма: {{ backgroundBonusSum }} / 3
            </span>
          </div>
          <div class="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <div v-for="key in ABILITY_KEYS" :key="key" class="field">
              <label class="text-[11px] text-muted">{{ ABILITY_LABELS[key] }}</label>
              <input
                type="number"
                class="input"
                style="min-height: 38px; padding: 6px 6px"
                :value="data.background.ability_bonuses[key]"
                min="0"
                max="2"
                @input="setBackgroundBonus(key, $event)"
              />
            </div>
          </div>
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Навыки предыстории</label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="skill in SKILL_KEYS"
              :key="skill"
              type="button"
              class="rounded-chip border px-2 py-1 text-[11px] font-semibold"
              :class="
                data.background.skill_proficiencies.includes(skill)
                  ? 'border-accent bg-accent/15 text-accent'
                  : 'border-line bg-surface text-muted hover:border-line-strong'
              "
              :aria-pressed="data.background.skill_proficiencies.includes(skill)"
              @click="toggleBackgroundSkill(skill)"
            >
              {{ skill }}
            </button>
          </div>
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Инструменты (по одному в строке)</label>
          <textarea
            class="input"
            rows="2"
            :value="data.background.tool_proficiencies.join('\n')"
            @change="onToolsInput"
          ></textarea>
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Заметки о снаряжении</label>
          <textarea v-model="data.background.equipment_notes" class="input" rows="2" maxlength="2000"></textarea>
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Заметки предыстории</label>
          <textarea v-model="data.background.notes" class="input" rows="2" maxlength="2000"></textarea>
        </div>
      </template>
    </section>

    <SrdPicker
      v-if="classPickerOpen"
      :open="true"
      :ruleset-code="rulesetCode"
      :kinds="classKinds"
      title="Выбрать класс из SRD"
      @close="classPickerOpen = false"
      @select="onClassSelected"
    />
    <SrdPicker
      v-if="speciesPickerOpen"
      :open="true"
      :ruleset-code="rulesetCode"
      :kinds="speciesKinds"
      title="Выбрать вид или линию из SRD"
      @close="speciesPickerOpen = false"
      @select="onSpeciesSelected"
    />
    <SrdPicker
      v-if="backgroundPickerOpen"
      :open="true"
      :ruleset-code="rulesetCode"
      :kinds="['background']"
      title="Выбрать предысторию из SRD"
      @close="backgroundPickerOpen = false"
      @select="onBackgroundSelected"
    />

    <BaseDialog
      v-if="removeIndex !== null"
      :open="true"
      title="Удалить класс?"
      size="sm"
      @close="removeIndex = null"
    >
      <p class="text-sm text-muted">
        Класс будет удалён из листа. Уровни и связанные расчёты пересчитаются.
      </p>
      <template #footer>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-secondary" @click="removeIndex = null">
            Отмена
          </button>
          <button type="button" class="btn btn-danger-solid" @click="confirmRemoveClass">
            Удалить
          </button>
        </div>
      </template>
    </BaseDialog>
  </div>
</template>
