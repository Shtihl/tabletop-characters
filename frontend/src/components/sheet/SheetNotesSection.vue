<script setup lang="ts">
import type { DndSheet } from '@/shared/dnd'

defineProps<{ data: DndSheet }>()
</script>

<template>
  <section class="card space-y-3">
    <h2 class="text-base font-semibold">Заметки и история</h2>
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="field">
        <label class="label" for="notes-personality">Черты характера</label>
        <textarea
          id="notes-personality"
          v-model="data.notes.personality"
          class="input"
          rows="3"
          maxlength="5000"
        ></textarea>
      </div>
      <div class="field">
        <label class="label" for="notes-ideals">Идеалы</label>
        <textarea
          id="notes-ideals"
          v-model="data.notes.ideals"
          class="input"
          rows="3"
          maxlength="5000"
        ></textarea>
      </div>
      <div class="field">
        <label class="label" for="notes-bonds">Привязанности</label>
        <textarea
          id="notes-bonds"
          v-model="data.notes.bonds"
          class="input"
          rows="3"
          maxlength="5000"
        ></textarea>
      </div>
      <div class="field">
        <label class="label" for="notes-flaws">Слабости</label>
        <textarea
          id="notes-flaws"
          v-model="data.notes.flaws"
          class="input"
          rows="3"
          maxlength="5000"
        ></textarea>
      </div>
    </div>
    <div class="field">
      <label class="label" for="notes-backstory">Предыстория</label>
      <textarea
        id="notes-backstory"
        v-model="data.notes.backstory"
        class="input"
        rows="6"
        maxlength="5000"
      ></textarea>
    </div>
  </section>
</template>
