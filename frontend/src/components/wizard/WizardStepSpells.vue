<script setup lang="ts">
import { computed, ref } from 'vue'

import WizardChoiceCard from '@/components/wizard/WizardChoiceCard.vue'
import { ruAbility, type SrdEntry } from '@/shared/srd'
import {
  classDataOf,
  classSpellsFor,
  findEntryByRef,
  finalAbilities,
  levelOneCasterData,
  spellLimits,
  type WizardDraft,
  type WizardSrdBundle,
} from '@/shared/wizard'

const props = defineProps<{
  draft: WizardDraft
  srd: WizardSrdBundle
}>()

const emit = defineEmits<{ skip: [] }>()

const query = ref('')
const limitNote = ref('')

const classEntry = computed(() => findEntryByRef(props.srd.classes, props.draft.class_ref))
const classData = computed(() => classDataOf(classEntry.value))
const casterData = computed(() => levelOneCasterData(classData.value))
const abilities = computed(() => finalAbilities(props.draft, props.srd))
const limits = computed(() => spellLimits(props.draft.system, classData.value, abilities.value))

const available = computed(() => classSpellsFor(classData.value, props.srd.spells))
const filteredCantrips = computed(() => filterEntries(available.value.cantrips))
const filteredLevelOne = computed(() => filterEntries(available.value.levelOne))

const modeLabel = computed(() => {
  const mode = limits.value?.mode ?? 'known'
  if (mode === 'spellbook') return 'книга заклинаний'
  if (mode === 'prepared') return 'подготовленные заклинания'
  return 'известные заклинания'
})

const spellSectionLabel = computed(() => {
  const mode = limits.value?.mode ?? 'known'
  if (mode === 'spellbook') return 'Заклинания 1 круга (в книге)'
  if (mode === 'prepared') return 'Заклинания 1 круга (подготовленные)'
  return 'Заклинания 1 круга (известные)'
})

function filterEntries(entries: SrdEntry[]): SrdEntry[] {
  const needle = query.value.trim().toLowerCase()
  if (!needle) return entries
  return entries.filter((entry) => {
    const data = entry.data
    return (
      entry.name.toLowerCase().includes(needle) ||
      entry.slug.toLowerCase().includes(needle) ||
      String(data.school ?? '').toLowerCase().includes(needle)
    )
  })
}

function toggleCantrip(entry: SrdEntry): void {
  const limit = limits.value?.cantrips ?? 0
  if (props.draft.cantrips.includes(entry.ref)) {
    props.draft.cantrips = props.draft.cantrips.filter((ref) => ref !== entry.ref)
    limitNote.value = ''
    return
  }
  if (props.draft.cantrips.length >= limit) {
    limitNote.value = `Можно выбрать не больше ${limit} заговоров.`
    return
  }
  props.draft.cantrips = [...props.draft.cantrips, entry.ref]
  limitNote.value = ''
}

function toggleSpell(entry: SrdEntry): void {
  const limit = limits.value?.spells ?? 0
  if (props.draft.spells.includes(entry.ref)) {
    props.draft.spells = props.draft.spells.filter((ref) => ref !== entry.ref)
    limitNote.value = ''
    return
  }
  if (props.draft.spells.length >= limit) {
    limitNote.value = `Можно выбрать не больше ${limit} заклинаний 1 круга.`
    return
  }
  props.draft.spells = [...props.draft.spells, entry.ref]
  limitNote.value = ''
}

function skip(): void {
  props.draft.cantrips = []
  props.draft.spells = []
  emit('skip')
}
</script>

<template>
  <div class="space-y-4">
    <div
      v-if="classData && limits && casterData"
      class="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line bg-surface px-3 py-2.5 text-xs"
    >
      <span>
        Класс: <strong class="text-ink">{{ classEntry?.name }} 1</strong> · База:
        <strong class="text-ink">{{ ruAbility(casterData.ability) }}</strong> · Формат:
        {{ modeLabel }}
      </span>
      <span class="text-muted">
        Заговоры: {{ draft.cantrips.length }} / {{ limits.cantrips }} · 1 круг:
        {{ draft.spells.length }} / {{ limits.spells }}
      </span>
    </div>

    <div
      class="banner banner-info"
      role="note"
    >
      <span>
        Шаг можно пропустить — заклинания всегда можно добавить позже в листе персонажа.
        Выбранные заклинания сохранятся со ссылкой на SRD и снимком данных.
      </span>
    </div>

    <div class="field">
      <label class="sr-only" for="wizard-spells-search">Поиск заклинаний</label>
      <input
        id="wizard-spells-search"
        v-model="query"
        type="search"
        class="input"
        autocomplete="off"
        placeholder="Поиск заклинания по названию или школе…"
      />
    </div>

    <div
      v-if="limitNote"
      class="banner banner-warning"
      role="alert"
    >
      <span>{{ limitNote }}</span>
    </div>

    <template v-if="limits">
      <section v-if="limits.cantrips > 0" class="space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-semibold">
            Заговоры
            <span class="font-normal text-muted">
              (выбрано {{ draft.cantrips.length }} из {{ limits.cantrips }})
            </span>
          </h3>
        </div>
        <div v-if="filteredCantrips.length" class="grid gap-2 sm:grid-cols-2">
          <WizardChoiceCard
            v-for="entry in filteredCantrips"
            :key="entry.ref"
            :entry="entry"
            :selected="draft.cantrips.includes(entry.ref)"
            @select="toggleCantrip"
          />
        </div>
        <p v-else class="rounded-control border border-line bg-surface p-3 text-sm text-muted">
          Ничего не найдено.
        </p>
      </section>

      <section v-if="limits.spells > 0" class="space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-semibold">
            {{ spellSectionLabel }}
            <span class="font-normal text-muted">
              (выбрано {{ draft.spells.length }} из {{ limits.spells }})
            </span>
          </h3>
        </div>
        <p v-if="limits.mode === 'spellbook'" class="text-xs text-muted">
          В книгу заклинаний на 1 уровне записываются заклинания 1 круга; подготовить их можно
          позже в листе.
        </p>
        <p v-else-if="limits.mode === 'prepared'" class="text-xs text-muted">
          Количество подготовленных заклинаний зависит от характеристики заклинаний и уровня.
        </p>
        <div v-if="filteredLevelOne.length" class="grid gap-2 sm:grid-cols-2">
          <WizardChoiceCard
            v-for="entry in filteredLevelOne"
            :key="entry.ref"
            :entry="entry"
            :selected="draft.spells.includes(entry.ref)"
            @select="toggleSpell"
          />
        </div>
        <p v-else class="rounded-control border border-line bg-surface p-3 text-sm text-muted">
          Ничего не найдено.
        </p>
      </section>
    </template>

    <div class="flex flex-wrap items-center gap-2 border-t border-line pt-3">
      <button type="button" class="btn btn-secondary btn-sm" @click="skip">
        Пропустить — добавлю в листе
      </button>
      <span class="text-xs text-muted">Перейти к имени персонажа без выбора заклинаний.</span>
    </div>
  </div>
</template>
