<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import { rulesetLabelKey } from '@/shared/characters'
import type { DndRulesetCode, WizardDraft } from '@/shared/wizard'

const props = defineProps<{ draft: WizardDraft }>()
const emit = defineEmits<{ changeSystem: [system: DndRulesetCode] }>()
const { t } = useI18n()

const OPTIONS: { code: DndRulesetCode; badge: string; text: string; points: string[] }[] = [
  {
    code: 'dnd5e-2024',
    badge: 'SRD 5.2',
    text: 'Обновлённые правила: бонусы характеристик от предыстории, черта происхождения и подклассы с 3 уровня.',
    points: ['Вид и линия без ASI', 'Предыстория: +2/+1 или +1/+1/+1', 'Подкласс в листе с 3 уровня'],
  },
  {
    code: 'dnd5e-2014',
    badge: 'SRD 5.1',
    text: 'Классическая редакция: бонусы характеристик от расы и подрасы, подклассы у части классов уже на 1 уровне.',
    points: ['Раса и подраса дают ASI', 'Предыстория без ASI', 'Подкласс на 1 уровне у жреца, чародея, колдуна'],
  },
]

function choose(code: DndRulesetCode): void {
  if (props.draft.system === code) return
  emit('changeSystem', code)
}
</script>

<template>
  <div class="space-y-4">
    <div
      class="banner banner-info"
      role="note"
    >
      <span>
        Мастер создаёт персонажа 1 уровня с одним классом. Мультикласс и уровни 2–20 добавляются
        позже в листе персонажа.
      </span>
    </div>

    <div class="grid gap-3 md:grid-cols-2">
      <button
        v-for="option in OPTIONS"
        :key="option.code"
        type="button"
        class="rounded-control border p-4 text-left transition-colors"
        :class="
          draft.system === option.code
            ? 'border-accent bg-accent/5 ring-1 ring-accent/30'
            : 'border-line bg-surface hover:border-line-strong'
        "
        :aria-pressed="draft.system === option.code"
        @click="choose(option.code)"
      >
        <span class="flex items-start justify-between gap-2">
          <span class="text-base font-semibold">{{ t(rulesetLabelKey(option.code)) }}</span>
          <span
            class="rounded-chip border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent"
          >
            {{ option.badge }}
          </span>
        </span>
        <span class="mt-2 block text-sm leading-relaxed text-muted">{{ option.text }}</span>
        <span class="mt-3 block space-y-1">
          <span
            v-for="point in option.points"
            :key="point"
            class="flex items-start gap-1.5 text-xs text-muted"
          >
            <span class="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true"></span>
            <span>{{ point }}</span>
          </span>
        </span>
        <span
          v-if="draft.system === option.code"
          class="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-accent"
        >
          <span aria-hidden="true">✓</span>
          Выбрано
        </span>
      </button>
    </div>
  </div>
</template>
