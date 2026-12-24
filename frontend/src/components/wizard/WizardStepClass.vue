<script setup lang="ts">
import { computed, ref } from 'vue'

import WizardChoiceCard from '@/components/wizard/WizardChoiceCard.vue'
import { entryFacts, ruAbility, type SrdEntry } from '@/shared/srd'
import {
  classDataOf,
  findEntryByRef,
  subclassDataOf,
  type WizardDraft,
  type WizardSrdBundle,
} from '@/shared/wizard'

const props = defineProps<{
  draft: WizardDraft
  srd: WizardSrdBundle
}>()

const query = ref('')

const filteredClasses = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return props.srd.classes.filter((entry) => {
    if (!needle) return true
    return (
      entry.name.toLowerCase().includes(needle) ||
      entry.slug.toLowerCase().includes(needle) ||
      entry.summary.toLowerCase().includes(needle)
    )
  })
})

const selectedEntry = computed(() => findEntryByRef(props.srd.classes, props.draft.class_ref))
const selectedData = computed(() => classDataOf(selectedEntry.value))

const levelOneSubclasses = computed(() => {
  const data = selectedData.value
  if (!data || props.draft.system !== 'dnd5e-2014') return []
  return props.srd.subclasses.filter((entry) => {
    const subclass = subclassDataOf(entry)
    return (
      subclass !== null &&
      subclass.class_slug === data.slug &&
      subclass.subclass_level <= 1
    )
  })
})

const subclassHint = computed(() => {
  const data = selectedData.value
  if (!data) return ''
  if (props.draft.system === 'dnd5e-2024') {
    return 'В D&D 5e 2024 подкласс выбирается на 3 уровне — его можно указать позже в листе персонажа.'
  }
  const level = data.subclass_level || 3
  return `Подкласс этого класса выбирается на ${level} уровне — его можно указать позже в листе персонажа.`
})

function selectClass(entry: SrdEntry): void {
  if (props.draft.class_ref === entry.ref) return
  props.draft.class_ref = entry.ref
  props.draft.subclass_ref = null
  props.draft.class_skills = []
  props.draft.class_tools = []
  props.draft.equipment_choices = {}
  props.draft.slot_choices = Object.fromEntries(
    Object.entries(props.draft.slot_choices).filter(([key]) => key.startsWith('bg:')),
  )
  props.draft.weapon_mastery = []
  props.draft.cantrips = []
  props.draft.spells = []
}

function selectSubclass(entry: SrdEntry): void {
  props.draft.subclass_ref = entry.ref
}

function classFacts(entry: SrdEntry) {
  const data = classDataOf(entry)
  if (!data) return []
  const facts = entryFacts(entry)
  if (data.primary_ability?.length) {
    facts.push({
      label: 'Основные характеристики',
      value: data.primary_ability.map((key) => ruAbility(key)).join(', '),
    })
  }
  return facts
}
</script>

<template>
  <div class="space-y-4">
    <div class="field">
      <label class="sr-only" for="wizard-class-search">Поиск класса</label>
      <input
        id="wizard-class-search"
        v-model="query"
        type="search"
        class="input"
        autocomplete="off"
        placeholder="Поиск класса…"
      />
    </div>

    <div v-if="filteredClasses.length" class="grid gap-3 sm:grid-cols-2">
      <WizardChoiceCard
        v-for="entry in filteredClasses"
        :key="entry.ref"
        :entry="entry"
        :selected="draft.class_ref === entry.ref"
        :facts="classFacts(entry)"
        @select="selectClass"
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
            Уровень 1 · Кость хитов {{ selectedData.hit_die }} · Спасброски:
            {{ selectedData.saving_throws.map((key) => ruAbility(key)).join(', ') }}
          </p>
        </div>
        <span
          class="rounded-chip border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent"
        >
          SRD
        </span>
      </div>

      <div
        v-if="(selectedData.features ?? []).some((feature) => feature.level === 1)"
        class="mt-3 space-y-1.5"
      >
        <p class="text-xs font-semibold text-muted">Особенности 1 уровня</p>
        <ul class="space-y-1 text-xs text-ink">
          <li
            v-for="feature in (selectedData.features ?? []).filter((row) => row.level === 1)"
            :key="feature.name"
            class="flex gap-1.5"
          >
            <span class="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true"></span>
            <span>{{ feature.name }}</span>
          </li>
        </ul>
      </div>

      <div class="mt-4 space-y-2 border-t border-line pt-3">
        <template v-if="levelOneSubclasses.length">
          <h4 class="text-sm font-semibold">Подкласс (выбирается на 1 уровне)</h4>
          <p class="text-xs text-muted">
            Для этого класса подкласс нужно выбрать уже сейчас.
          </p>
          <div class="grid gap-2 sm:grid-cols-2">
            <WizardChoiceCard
              v-for="entry in levelOneSubclasses"
              :key="entry.ref"
              :entry="entry"
              :selected="draft.subclass_ref === entry.ref"
              @select="selectSubclass"
            />
          </div>
        </template>
        <p v-else class="text-xs leading-relaxed text-muted">{{ subclassHint }}</p>
      </div>
    </section>
  </div>
</template>
