<script setup lang="ts">
import { computed, ref } from 'vue'

import AvatarBadge from '@/components/AvatarBadge.vue'
import {
  ABILITY_KEYS,
  ABILITY_LABELS,
  ABILITY_SHORT,
  AVATAR_PALETTE,
  abilityModifier,
  formatSigned,
  type AbilityBonuses,
} from '@/shared/dnd'
import { ruSkill } from '@/shared/srd'
import {
  backgroundBonusesOf,
  backgroundDataOf,
  buildWizardCharacter,
  classDataOf,
  findEntryByRef,
  finalAbilities,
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

const emit = defineEmits<{ create: [] }>()

const nameTouched = ref(false)

const classEntry = computed(() => findEntryByRef(props.srd.classes, props.draft.class_ref))
const classData = computed(() => classDataOf(classEntry.value))
const subclassEntry = computed(() =>
  findEntryByRef(props.srd.subclasses, props.draft.subclass_ref),
)
const speciesEntry = computed(() => findEntryByRef(props.srd.species, props.draft.species_ref))
const speciesData = computed(() => speciesDataOf(speciesEntry.value))
const subspeciesEntry = computed(() =>
  findEntryByRef(props.srd.subspecies, props.draft.subspecies_ref),
)
const subspeciesData = computed(() => subspeciesDataOf(subspeciesEntry.value))
const backgroundEntry = computed(() =>
  findEntryByRef(props.srd.backgrounds, props.draft.background_ref),
)
const backgroundData = computed(() => backgroundDataOf(backgroundEntry.value))

const abilities = computed(() => finalAbilities(props.draft, props.srd))
const speciesBonus = computed<AbilityBonuses>(() =>
  speciesBonuses(props.draft, speciesEntry.value, subspeciesEntry.value),
)
const backgroundBonus = computed<AbilityBonuses>(() => backgroundBonusesOf(props.draft))

const nameError = computed(() => {
  if (!nameTouched.value) return ''
  const name = props.draft.name.trim()
  if (!name) return 'Введите имя персонажа'
  if (name.length > 100) return 'Имя не должно превышать 100 символов'
  return ''
})

const preview = computed(() => {
  if (!classData.value) return null
  return buildWizardCharacter(props.draft, props.srd)
})

const skillNames = computed(() => {
  const list: string[] = []
  for (const skill of backgroundData.value?.skill_proficiencies ?? []) {
    if (!list.includes(ruSkill(skill))) list.push(ruSkill(skill))
  }
  for (const skill of props.draft.class_skills) {
    if (!list.includes(ruSkill(skill))) list.push(ruSkill(skill))
  }
  return list
})

const spellNames = computed(() => {
  const refs = [...props.draft.cantrips, ...props.draft.spells]
  const names: string[] = []
  for (const ref of refs) {
    const entry = findEntryByRef(props.srd.spells, ref)
    if (entry && !names.includes(entry.name)) names.push(entry.name)
  }
  return names
})

const inventorySummary = computed(() => {
  const items = preview.value?.data.inventory ?? []
  return items.map((item) => ({
    name: item.name,
    qty: item.qty,
  }))
})

const featureSummary = computed(() => preview.value?.data.features ?? [])

function speciesLine(): string {
  const base = speciesEntry.value?.name ?? ''
  if (!base) return ''
  const lineage = subspeciesEntry.value?.name
  return lineage ? `${base} (${lineage})` : base
}

function classLine(): string {
  if (!classEntry.value) return ''
  const subclass = subclassEntry.value ? ` · ${subclassEntry.value.name}` : ''
  return `${classEntry.value.name} 1${subclass}`
}

function chooseColor(color: string): void {
  props.draft.avatar_color = color
}

function submit(): void {
  nameTouched.value = true
  if (nameError.value) return
  emit('create')
}

function scoreParts(key: (typeof ABILITY_KEYS)[number]): string {
  const parts_part: string[] = []
  const s = Number(speciesBonus.value[key] ?? 0)
  const b = Number(backgroundBonus.value[key] ?? 0)
  if (s) parts_part.push(`вид ${formatSigned(s)}`)
  if (b) parts_part.push(`предыстория ${formatSigned(b)}`)
  return parts_part.join(', ')
}
</script>

<template>
  <div class="space-y-4">
    <div class="space-y-3">
      <div class="field">
        <label class="label" for="wizard-character-name">
          Имя персонажа <span class="text-danger" aria-hidden="true">*</span>
        </label>
        <input
          id="wizard-character-name"
          v-model="draft.name"
          type="text"
          class="input"
          maxlength="100"
          autocomplete="off"
          placeholder="Например, Арамиль"
          :aria-invalid="nameError ? 'true' : undefined"
          :aria-describedby="nameError ? 'wizard-character-name-error' : undefined"
          @blur="nameTouched = true"
        />
        <p v-if="nameError" id="wizard-character-name-error" class="field-error" role="alert">
          {{ nameError }}
        </p>
        <p v-else class="field-hint">1–100 символов. Имя можно изменить позже в листе.</p>
      </div>

      <div class="space-y-1.5">
        <p class="text-sm font-semibold">Цвет аватара</p>
        <div class="flex flex-wrap items-center gap-2">
          <div
            v-for="(color, index) in AVATAR_PALETTE"
            :key="color"
            class="flex"
          >
            <button
              type="button"
              class="h-9 w-9 rounded-full border-2 transition-transform"
              :class="
                draft.avatar_color === color
                  ? 'scale-110 border-ink'
                  : 'border-transparent hover:scale-105'
              "
              :style="{ backgroundColor: color }"
              :aria-label="`Цвет аватара ${index + 1}`"
              :aria-pressed="draft.avatar_color === color"
              @click="chooseColor(color)"
            ></button>
          </div>
          <AvatarBadge
            :name="draft.name || '?'"
            :color="draft.avatar_color"
            size="md"
          />
        </div>
      </div>

      <div class="field">
        <label class="label" for="wizard-alignment">Мировоззрение</label>
        <input
          id="wizard-alignment"
          v-model="draft.alignment"
          type="text"
          class="input"
          maxlength="100"
          autocomplete="off"
          placeholder="Например, Нейтрально-добрый"
        />
      </div>

      <div class="field">
        <label class="label" for="wizard-notes">Заметки и предыстория</label>
        <textarea
          id="wizard-notes"
          v-model="draft.notes"
          class="input min-h-[100px] resize-y"
          maxlength="5000"
          rows="4"
          placeholder="Характер, цели, важные детали биографии…"
        ></textarea>
      </div>
    </div>

    <section class="rounded-control border border-line bg-surface p-4">
      <h3 class="text-base font-semibold">Сводка будущего персонажа</h3>
      <p class="mt-1 text-sm text-muted">
        {{ speciesLine() || 'Вид не выбран' }}
        <template v-if="(draft.species_size || speciesData?.size) === 'Small'">
          · Маленький
        </template>
        <template v-else-if="draft.species_size || speciesData?.size">
          · Средний
        </template>
        <template v-if="subspeciesData?.damage_type">
          · {{ subspeciesData.damage_type }}
        </template>
      </p>
      <p class="mt-1 text-sm font-semibold text-ink">
        {{ classLine() || 'Класс не выбран' }}
        <template v-if="backgroundEntry"> · Предыстория: {{ backgroundEntry.name }}</template>
      </p>

      <div class="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
        <div
          v-for="key in ABILITY_KEYS"
          :key="key"
          class="rounded-control border border-line bg-raised/40 px-2 py-1.5 text-center"
        >
          <p class="text-[10px] font-bold tracking-wide text-muted">{{ ABILITY_SHORT[key] }}</p>
          <p class="text-base font-semibold tabular-nums">{{ abilities[key] }}</p>
          <p class="text-[10px] text-muted">
            {{ formatSigned(abilityModifier(abilities[key])) }}
          </p>
        </div>
      </div>
      <p class="mt-2 text-[11px] leading-relaxed text-muted">
        <template v-for="key in ABILITY_KEYS" :key="`bonus-${key}`">
          <template v-if="scoreParts(key)">
            {{ ABILITY_LABELS[key] }}: {{ abilities[key] }} ({{ scoreParts(key) }}).
          </template>
        </template>
      </p>

      <dl class="mt-3 space-y-2 border-t border-line pt-3 text-xs">
        <div>
          <dt class="font-semibold text-muted">Навыки</dt>
          <dd class="mt-0.5 text-ink">
            {{ skillNames.length ? skillNames.join(', ') : '—' }}
          </dd>
        </div>
        <div v-if="spellNames.length">
          <dt class="font-semibold text-muted">Заклинания</dt>
          <dd class="mt-0.5 text-ink">{{ spellNames.join(', ') }}</dd>
        </div>
        <div v-if="featureSummary.length">
          <dt class="font-semibold text-muted">Особенности</dt>
          <dd class="mt-0.5 text-ink">
            {{ featureSummary.map((feature) => feature.name).join(', ') }}
          </dd>
        </div>
        <div v-if="inventorySummary.length">
          <dt class="font-semibold text-muted">
            Снаряжение ({{ inventorySummary.reduce((sum, item) => sum + item.qty, 0) }} предм.)
          </dt>
          <dd class="mt-1 flex flex-wrap gap-1.5">
            <span
              v-for="item in inventorySummary"
              :key="item.name"
              class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] text-ink"
            >
              {{ item.name }}<template v-if="item.qty > 1"> ×{{ item.qty }}</template>
            </span>
          </dd>
        </div>
      </dl>
    </section>

    <div class="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
      <p class="text-xs text-muted">
        После создания откроется лист персонажа, где можно продолжить редактирование.
      </p>
      <button
        type="button"
        class="btn btn-primary hidden sm:inline-flex"
        @click="submit"
      >
        Создать персонажа
      </button>
    </div>
  </div>
</template>
