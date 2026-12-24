<script setup lang="ts">
import { computed, ref } from 'vue'

import { ruSkill } from '@/shared/srd'
import {
  DEFAULT_LANGUAGES,
  backgroundDataOf,
  classDataOf,
  findEntryByRef,
  speciesDataOf,
  type WizardDraft,
  type WizardSrdBundle,
} from '@/shared/wizard'
import type { SrdSkillChoice } from '@/shared/srd'

const props = defineProps<{
  draft: WizardDraft
  srd: WizardSrdBundle
}>()

const customLanguage = ref('')

const classEntry = computed(() => findEntryByRef(props.srd.classes, props.draft.class_ref))
const classData = computed(() => classDataOf(classEntry.value))
const speciesEntry = computed(() => findEntryByRef(props.srd.species, props.draft.species_ref))
const speciesData = computed(() => speciesDataOf(speciesEntry.value))
const backgroundEntry = computed(() =>
  findEntryByRef(props.srd.backgrounds, props.draft.background_ref),
)
const backgroundData = computed(() => backgroundDataOf(backgroundEntry.value))

const classSkillGroups = computed<SrdSkillChoice[]>(() =>
  (classData.value?.skill_choices ?? []).filter((group) => group.kind !== 'tool'),
)
const classToolGroups = computed<SrdSkillChoice[]>(() =>
  (classData.value?.skill_choices ?? []).filter((group) => group.kind === 'tool'),
)
const backgroundToolGroups = computed<SrdSkillChoice[]>(
  () => backgroundData.value?.tool_choices ?? [],
)

const backgroundSkills = computed(() =>
  (backgroundData.value?.skill_proficiencies ?? []).filter(Boolean),
)
const backgroundTools = computed(() =>
  (backgroundData.value?.tool_proficiencies ?? []).map(cleanToolName).filter(Boolean),
)

const languageCount = computed(() => {
  const speciesCount = Number(speciesData.value?.language_choices ?? 0)
  const backgroundCount =
    props.draft.system === 'dnd5e-2014'
      ? Number(backgroundData.value?.language_choices ?? 0)
      : 0
  return Math.max(0, speciesCount + backgroundCount)
})

const fixedLanguages = computed(() =>
  (speciesData.value?.languages ?? []).filter(Boolean),
)

const chosenLanguages = computed(() =>
  props.draft.languages_chosen.filter((value) => value.trim()),
)

function cleanToolName(value: string): string {
  return value.replace(/^Tool:\s*/i, '').trim()
}

function selectedSkills(from: string[]): string[] {
  return props.draft.class_skills.filter((skill) => from.includes(skill))
}

function toggleSkill(from: string[], choose: number, skill: string): void {
  if (props.draft.class_skills.includes(skill)) {
    props.draft.class_skills = props.draft.class_skills.filter((item) => item !== skill)
    return
  }
  if (selectedSkills(from).length >= choose) return
  props.draft.class_skills = [...props.draft.class_skills, skill]
}

function selectedTools(list: string[], from: string[]): string[] {
  const allowed = new Set(from.map(cleanToolName))
  return list.filter((tool) => allowed.has(cleanToolName(tool)))
}

function toggleClassTool(from: string[], choose: number, option: string): void {
  const name = cleanToolName(option)
  const exists = props.draft.class_tools.some((tool) => cleanToolName(tool) === name)
  if (exists) {
    props.draft.class_tools = props.draft.class_tools.filter(
      (tool) => cleanToolName(tool) !== name,
    )
    return
  }
  if (selectedTools(props.draft.class_tools, from).length >= choose) return
  props.draft.class_tools = [...props.draft.class_tools, option]
}

function toggleBackgroundTool(from: string[], choose: number, option: string): void {
  const name = cleanToolName(option)
  const exists = props.draft.tool_choices.some((tool) => cleanToolName(tool) === name)
  if (exists) {
    props.draft.tool_choices = props.draft.tool_choices.filter(
      (tool) => cleanToolName(tool) !== name,
    )
    return
  }
  if (selectedTools(props.draft.tool_choices, from).length >= choose) return
  props.draft.tool_choices = [...props.draft.tool_choices, option]
}

function isClassToolSelected(option: string): boolean {
  const name = cleanToolName(option)
  return props.draft.class_tools.some((tool) => cleanToolName(tool) === name)
}

function isBackgroundToolSelected(option: string): boolean {
  const name = cleanToolName(option)
  return props.draft.tool_choices.some((tool) => cleanToolName(tool) === name)
}

function toggleLanguage(language: string): void {
  if (props.draft.languages_chosen.includes(language)) {
    props.draft.languages_chosen = props.draft.languages_chosen.filter(
      (item) => item !== language,
    )
    return
  }
  if (chosenLanguages.value.length >= languageCount.value) return
  props.draft.languages_chosen = [...props.draft.languages_chosen, language]
}

function addCustomLanguage(): void {
  const value = customLanguage.value.trim().slice(0, 60)
  if (!value) return
  if (chosenLanguages.value.length >= languageCount.value) return
  if (props.draft.languages_chosen.includes(value)) {
    customLanguage.value = ''
    return
  }
  props.draft.languages_chosen = [...props.draft.languages_chosen, value]
  customLanguage.value = ''
}

function removeLanguage(language: string): void {
  props.draft.languages_chosen = props.draft.languages_chosen.filter(
    (item) => item !== language,
  )
}
</script>

<template>
  <div class="space-y-4">
    <div
      v-if="backgroundSkills.length || backgroundTools.length"
      class="rounded-control border border-line bg-surface p-3"
    >
      <p class="text-xs font-semibold uppercase tracking-wide text-muted">
        Уже даёт предыстория {{ backgroundEntry?.name }}
      </p>
      <div class="mt-2 flex flex-wrap gap-1.5">
        <span
          v-for="skill in backgroundSkills"
          :key="`bg-skill-${skill}`"
          class="rounded-chip border border-success-line bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success"
        >
          {{ ruSkill(skill) }}
        </span>
        <span
          v-for="tool in backgroundTools"
          :key="`bg-tool-${tool}`"
          class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted"
        >
          {{ tool }}
        </span>
      </div>
    </div>

    <section v-if="classData" class="space-y-3">
      <h3 class="text-sm font-semibold">Навыки класса {{ classEntry?.name }}</h3>
      <div
        v-for="(group, groupIndex) in classSkillGroups"
        :key="`skill-group-${groupIndex}`"
        class="rounded-control border border-line bg-surface p-3"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs font-semibold text-muted">
            Выберите {{ group.choose }} навыка
            <span class="font-normal">
              (выбрано {{ selectedSkills(group.from).length }} из {{ group.choose }})
            </span>
          </p>
          <span v-if="group.desc" class="text-[11px] text-subtle">{{ group.desc }}</span>
        </div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <button
            v-for="skill in group.from"
            :key="skill"
            type="button"
            class="min-h-[38px] rounded-chip border px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="
              draft.class_skills.includes(skill)
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="draft.class_skills.includes(skill)"
            @click="toggleSkill(group.from, group.choose, skill)"
          >
            {{ ruSkill(skill) }}
            <span
              v-if="backgroundSkills.includes(skill)"
              class="ml-1 text-[10px] font-normal opacity-75"
            >
              (есть от предыстории)
            </span>
          </button>
        </div>
      </div>
    </section>

    <section v-if="classToolGroups.length" class="space-y-3">
      <h3 class="text-sm font-semibold">Инструменты и наборы класса</h3>
      <div
        v-for="(group, groupIndex) in classToolGroups"
        :key="`tool-group-${groupIndex}`"
        class="rounded-control border border-line bg-surface p-3"
      >
        <p class="text-xs font-semibold text-muted">
          Выберите {{ group.choose }}
          <span class="font-normal">
            (выбрано {{ selectedTools(draft.class_tools, group.from).length }} из
            {{ group.choose }})
          </span>
        </p>
        <p v-if="group.desc" class="mt-0.5 text-[11px] text-subtle">{{ group.desc }}</p>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <button
            v-for="option in group.from"
            :key="option"
            type="button"
            class="min-h-[38px] rounded-chip border px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="
              isClassToolSelected(option)
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="isClassToolSelected(option)"
            :disabled="
              !isClassToolSelected(option) &&
              selectedTools(draft.class_tools, group.from).length >= group.choose
            "
            @click="toggleClassTool(group.from, group.choose, option)"
          >
            {{ cleanToolName(option) }}
          </button>
        </div>
      </div>
    </section>

    <section v-if="backgroundToolGroups.length" class="space-y-3">
      <h3 class="text-sm font-semibold">Инструменты предыстории</h3>
      <div
        v-for="(group, groupIndex) in backgroundToolGroups"
        :key="`bg-tool-group-${groupIndex}`"
        class="rounded-control border border-line bg-surface p-3"
      >
        <p class="text-xs font-semibold text-muted">
          Выберите {{ group.choose }}
          <span class="font-normal">
            (выбрано {{ selectedTools(draft.tool_choices, group.from).length }} из
            {{ group.choose }})
          </span>
        </p>
        <p v-if="group.desc" class="mt-0.5 text-[11px] text-subtle">{{ group.desc }}</p>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <button
            v-for="option in group.from"
            :key="option"
            type="button"
            class="min-h-[38px] rounded-chip border px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="
              isBackgroundToolSelected(option)
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="isBackgroundToolSelected(option)"
            :disabled="
              !isBackgroundToolSelected(option) &&
              selectedTools(draft.tool_choices, group.from).length >= group.choose
            "
            @click="toggleBackgroundTool(group.from, group.choose, option)"
          >
            {{ cleanToolName(option) }}
          </button>
        </div>
      </div>
    </section>

    <section class="rounded-control border border-line bg-surface p-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-semibold">Языки</h3>
        <span v-if="languageCount > 0" class="text-xs text-muted">
          Выбрано {{ chosenLanguages.length }} из {{ languageCount }}
        </span>
      </div>
      <p v-if="fixedLanguages.length" class="mt-1.5 text-xs text-muted">
        Языки вида: {{ fixedLanguages.join(', ') }}.
      </p>
      <p v-if="languageCount === 0" class="mt-1.5 text-xs text-muted">
        Дополнительные языки выбирать не нужно — они определяются видом и предысторией.
      </p>
      <template v-else>
        <p class="mt-1.5 text-xs text-muted">
          Выберите {{ languageCount }}
          {{
            languageCount === 1 ? 'язык' : languageCount < 5 ? 'языка' : 'языков'
          }}
          из списка или добавьте свой.
        </p>
        <div v-if="chosenLanguages.length" class="mt-2 flex flex-wrap gap-1.5">
          <span
            v-for="language in chosenLanguages"
            :key="language"
            class="inline-flex items-center gap-1 rounded-chip border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent"
          >
            {{ language }}
            <button
              type="button"
              class="text-accent/80 hover:text-ink"
              :aria-label="`Убрать язык ${language}`"
              @click="removeLanguage(language)"
            >
              ×
            </button>
          </span>
        </div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <button
            v-for="language in DEFAULT_LANGUAGES"
            :key="language"
            type="button"
            class="min-h-[36px] rounded-chip border px-2.5 py-1 text-xs font-semibold transition-colors"
            :class="
              draft.languages_chosen.includes(language)
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="draft.languages_chosen.includes(language)"
            :disabled="
              !draft.languages_chosen.includes(language) &&
              chosenLanguages.length >= languageCount
            "
            @click="toggleLanguage(language)"
          >
            {{ language }}
          </button>
        </div>
        <div class="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            v-model="customLanguage"
            class="input"
            style="min-height: 40px; padding: 6px 10px"
            maxlength="60"
            placeholder="Другой язык…"
            aria-label="Добавить свой язык"
            :disabled="chosenLanguages.length >= languageCount"
            @keydown.enter.prevent="addCustomLanguage"
          />
          <button
            type="button"
            class="btn btn-secondary btn-sm shrink-0"
            :disabled="!customLanguage.trim() || chosenLanguages.length >= languageCount"
            @click="addCustomLanguage"
          >
            Добавить язык
          </button>
        </div>
      </template>
    </section>
  </div>
</template>
