<script setup lang="ts">
import { computed, ref } from 'vue'

import { entryDescription, entryFacts, type SrdEntry, type SrdFact } from '@/shared/srd'

const props = withDefaults(
  defineProps<{
    entry: SrdEntry
    selected: boolean
    name?: string
    facts?: SrdFact[]
    description?: string
  }>(),
  { name: '', facts: undefined, description: '' },
)

const emit = defineEmits<{ select: [entry: SrdEntry] }>()

const expanded = ref(false)
const displayName = computed(() => props.name || props.entry.name)
const facts = computed(() => props.facts ?? entryFacts(props.entry))
const description = computed(() => props.description || entryDescription(props.entry))
const summary = computed(() => props.entry.summary ?? '')
</script>

<template>
  <div
    class="rounded-control border p-3 transition-colors"
    :class="
      selected
        ? 'border-accent bg-accent/5 ring-1 ring-accent/30'
        : 'border-line bg-surface hover:border-line-strong'
    "
  >
    <div class="flex items-start gap-2.5">
      <button
        type="button"
        class="min-w-0 flex-1 text-left"
        :aria-pressed="selected"
        @click="emit('select', entry)"
      >
        <span class="flex flex-wrap items-center gap-2">
          <span class="text-sm font-semibold leading-snug">{{ displayName }}</span>
          <span
            v-if="entry.kind === 'subspecies' || entry.kind === 'subclass'"
            class="rounded-chip border border-line bg-raised px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted"
          >
            {{ entry.kind === 'subspecies' ? 'Линия' : 'Подкласс' }}
          </span>
          <span
            class="rounded-chip border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent"
          >
            SRD
          </span>
        </span>
        <span v-if="summary" class="mt-1 line-clamp-2 block text-xs text-muted">
          {{ summary }}
        </span>
      </button>
      <span
        class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold"
        :class="
          selected
            ? 'border-accent bg-accent text-accent-contrast'
            : 'border-line-strong text-transparent'
        "
        aria-hidden="true"
      >
        ✓
      </span>
    </div>

    <div class="mt-2">
      <button
        type="button"
        class="text-xs font-semibold text-accent"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? 'Скрыть подробности' : 'Подробнее' }}
      </button>
      <div v-if="expanded" class="mt-2 space-y-2 border-t border-line pt-2">
        <dl v-if="facts.length" class="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-2">
          <div v-for="fact in facts" :key="fact.label" class="flex gap-1">
            <dt class="text-muted">{{ fact.label }}:</dt>
            <dd class="min-w-0 text-ink">{{ fact.value }}</dd>
          </div>
        </dl>
        <p v-if="description" class="whitespace-pre-line text-xs leading-relaxed text-muted">
          {{ description.slice(0, 1600) }}
        </p>
      </div>
    </div>
  </div>
</template>
