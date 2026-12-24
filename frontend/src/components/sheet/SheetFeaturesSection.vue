<script setup lang="ts">
import { computed, ref } from 'vue'

import SrdPicker from '@/components/srd/SrdPicker.vue'
import {
  createManualFeature,
  featureEntryToFeature,
  type DndSheet,
  type Feature,
  type Proficiencies,
} from '@/shared/dnd'
import type { SrdEntry } from '@/shared/srd'
import type { DndRulesetCode } from '@/shared/wizard'

const props = defineProps<{
  data: DndSheet
  rulesetCode: DndRulesetCode
}>()

const featurePickerOpen = ref(false)
const MASTERIES = ['Cleave', 'Graze', 'Nick', 'Push', 'Sap', 'Slow', 'Topple', 'Vex']

const showMastery = computed(() => props.rulesetCode === 'dnd5e-2024')

function addManualFeature(): void {
  props.data.features.push(createManualFeature())
}

function onFeaturePicked(entry: SrdEntry): void {
  props.data.features.push(featureEntryToFeature(entry))
  featurePickerOpen.value = false
}

function removeFeature(index: number): void {
  props.data.features.splice(index, 1)
}

function toggleUses(feature: Feature): void {
  if (feature.uses) {
    feature.uses = null
  } else {
    feature.uses = { max: 1, used: 0, recharge: 'long' }
  }
}

function setUsesMax(feature: Feature, event: Event): void {
  if (!feature.uses) return
  const value = Number((event.target as HTMLInputElement).value)
  const max = Number.isFinite(value) ? Math.min(99, Math.max(1, Math.round(value))) : 1
  feature.uses.max = max
  if (feature.uses.used > max) feature.uses.used = max
}

function changeUsesUsed(feature: Feature, delta: number): void {
  if (!feature.uses) return
  feature.uses.used = Math.min(feature.uses.max, Math.max(0, feature.uses.used + delta))
}

function setRecharge(feature: Feature, event: Event): void {
  if (!feature.uses) return
  const raw = (event.target as HTMLSelectElement).value
  feature.uses.recharge = raw === 'short' || raw === 'long' || raw === 'day' ? raw : null
}

function toggleMastery(classIndex: number, mastery: string): void {
  const entry = props.data.classes[classIndex]
  if (!entry) return
  const current = entry.weapon_mastery
  const index = current.indexOf(mastery)
  if (index >= 0) current.splice(index, 1)
  else if (current.length < 10) current.push(mastery)
}

function removeMastery(classIndex: number, mastery: string): void {
  const entry = props.data.classes[classIndex]
  if (!entry) return
  const index = entry.weapon_mastery.indexOf(mastery)
  if (index >= 0) entry.weapon_mastery.splice(index, 1)
}

function setProficiency(key: keyof Proficiencies, event: Event): void {
  const raw = (event.target as HTMLInputElement).value
  props.data.proficiencies[key] = Array.from(
    new Set(
      raw
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  ).slice(0, 50)
}
</script>

<template>
  <div class="space-y-4">
    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-base font-semibold">Особенности</h2>
        <div class="flex flex-wrap gap-1.5">
          <button type="button" class="btn btn-secondary btn-sm" @click="featurePickerOpen = true">
            + Из SRD
          </button>
          <button type="button" class="btn btn-ghost btn-sm" @click="addManualFeature">
            + Вручную
          </button>
        </div>
      </div>
      <p v-if="data.features.length === 0" class="text-sm text-muted">
        Особенностей пока нет. Добавьте классовую черту или умение из SRD.
      </p>

      <div
        v-for="(feature, index) in data.features"
        :key="feature.id"
        class="space-y-2.5 rounded-control border border-line bg-surface p-3"
      >
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1 space-y-2">
            <div class="flex items-center gap-2">
              <input
                v-model="feature.name"
                class="input min-w-0 flex-1"
                style="min-height: 38px; padding: 6px 9px"
                maxlength="100"
                placeholder="Название особенности"
                aria-label="Название особенности"
              />
              <span
                v-if="feature.ref"
                class="rounded-chip border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold text-accent"
              >
                SRD
              </span>
            </div>
            <input
              v-model="feature.source"
              class="input"
              style="min-height: 38px; padding: 6px 9px"
              maxlength="100"
              placeholder="Источник (класс, вид, предыстория)"
              aria-label="Источник особенности"
            />
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-sm shrink-0"
            :aria-label="`Удалить особенность ${feature.name}`"
            @click="removeFeature(index)"
          >
            ✕
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="btn btn-secondary btn-sm"
            :aria-pressed="Boolean(feature.uses)"
            @click="toggleUses(feature)"
          >
            {{ feature.uses ? 'Убрать использования' : '+ Использования' }}
          </button>
        </div>
        <div v-if="feature.uses" class="flex flex-wrap items-end gap-2">
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Максимум</label>
            <input
              type="number"
              class="input w-20"
              style="min-height: 36px; padding: 4px 6px"
              min="1"
              max="99"
              :value="feature.uses.max"
              @input="setUsesMax(feature, $event)"
            />
          </div>
          <div class="field">
            <span class="text-[11px] font-semibold text-muted">Осталось</span>
            <div class="flex items-center gap-1">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                :disabled="feature.uses.used >= feature.uses.max"
                :aria-label="`Уменьшить использования ${feature.name}`"
                @click="changeUsesUsed(feature, 1)"
              >
                −
              </button>
              <span class="min-w-10 text-center text-sm font-semibold tabular-nums">
                {{ feature.uses.max - feature.uses.used }} / {{ feature.uses.max }}
              </span>
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                :disabled="feature.uses.used <= 0"
                :aria-label="`Увеличить использования ${feature.name}`"
                @click="changeUsesUsed(feature, -1)"
              >
                +
              </button>
              <button
                type="button"
                class="btn btn-ghost btn-sm"
                title="Восстановить все использования"
                :disabled="feature.uses.used === 0"
                @click="feature.uses.used = 0"
              >
                Сброс
              </button>
            </div>
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Отдых</label>
            <select
              class="input"
              style="min-height: 36px; padding: 4px 26px 4px 8px"
              :value="feature.uses.recharge ?? ''"
              @change="setRecharge(feature, $event)"
            >
              <option value="">—</option>
              <option value="short">Короткий</option>
              <option value="long">Длинный</option>
              <option value="day">День</option>
            </select>
          </div>
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Заметки</label>
          <textarea v-model="feature.notes" class="input" rows="2" maxlength="2000"></textarea>
        </div>
      </div>
    </section>

    <section v-if="showMastery" class="card space-y-3">
      <h2 class="text-base font-semibold">Мастерство оружия</h2>
      <p v-if="data.classes.length === 0" class="text-sm text-muted">
        Добавьте класс, чтобы выбрать свойства мастерства оружия.
      </p>
      <div
        v-for="(entry, classIndex) in data.classes"
        :key="classIndex"
        class="space-y-2 rounded-control border border-line bg-surface p-2.5"
      >
        <p class="text-xs font-semibold text-muted">{{ entry.name || 'Класс' }}</p>
        <div class="flex flex-wrap gap-1.5">
          <span
            v-for="mastery in entry.weapon_mastery"
            :key="mastery"
            class="inline-flex items-center gap-1 rounded-chip border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent"
          >
            {{ mastery }}
            <button
              type="button"
              class="text-accent/80 hover:text-ink"
              :aria-label="`Убрать мастерство ${mastery}`"
              @click="removeMastery(classIndex, mastery)"
            >
              ×
            </button>
          </span>
          <span v-if="entry.weapon_mastery.length === 0" class="text-xs text-muted">
            Не выбрано
          </span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="mastery in MASTERIES"
            :key="mastery"
            type="button"
            class="rounded-chip border px-2 py-1 text-[11px] font-semibold"
            :class="
              entry.weapon_mastery.includes(mastery)
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="entry.weapon_mastery.includes(mastery)"
            @click="toggleMastery(classIndex, mastery)"
          >
            {{ mastery }}
          </button>
        </div>
      </div>
    </section>

    <section class="card space-y-3">
      <h2 class="text-base font-semibold">Владения</h2>
      <div class="space-y-2">
        <div class="field">
          <label class="text-[11px] font-semibold text-muted" for="prof-armor">
            Броня (через запятую)
          </label>
          <input
            id="prof-armor"
            class="input"
            style="min-height: 38px; padding: 6px 8px"
            :value="data.proficiencies.armor.join(', ')"
            @change="setProficiency('armor', $event)"
          />
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted" for="prof-weapons">
            Оружие (через запятую)
          </label>
          <input
            id="prof-weapons"
            class="input"
            style="min-height: 38px; padding: 6px 8px"
            :value="data.proficiencies.weapons.join(', ')"
            @change="setProficiency('weapons', $event)"
          />
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted" for="prof-tools">
            Инструменты (через запятую)
          </label>
          <input
            id="prof-tools"
            class="input"
            style="min-height: 38px; padding: 6px 8px"
            :value="data.proficiencies.tools.join(', ')"
            @change="setProficiency('tools', $event)"
          />
        </div>
        <div class="field">
          <label class="text-[11px] font-semibold text-muted" for="prof-languages">
            Языки (через запятую)
          </label>
          <input
            id="prof-languages"
            class="input"
            style="min-height: 38px; padding: 6px 8px"
            :value="data.proficiencies.languages.join(', ')"
            @change="setProficiency('languages', $event)"
          />
        </div>
      </div>
    </section>

    <SrdPicker
      v-if="featurePickerOpen"
      :open="true"
      :ruleset-code="rulesetCode"
      :kinds="['feature', 'feat']"
      title="Добавить особенность из SRD"
      @close="featurePickerOpen = false"
      @select="onFeaturePicked"
    />
  </div>
</template>
