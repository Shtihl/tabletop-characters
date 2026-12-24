<script setup lang="ts">
import { computed, ref } from 'vue'

import SrdPicker from '@/components/srd/SrdPicker.vue'
import {
  createManualInventoryItem,
  equipmentEntryToInventory,
  type DndComputed,
  type DndSheet,
  type InventoryItem,
} from '@/shared/dnd'
import type { SrdEntry } from '@/shared/srd'
import type { DndRulesetCode } from '@/shared/wizard'

const props = defineProps<{
  data: DndSheet
  computed: DndComputed | null
  rulesetCode: DndRulesetCode
}>()

const pickerOpen = ref(false)

const totalWeight = computed(() => {
  if (props.computed?.weight_total != null) return props.computed.weight_total
  return props.data.inventory.reduce((sum, item) => sum + Number(item.weight ?? 0) * item.qty, 0)
})

function addFromSrd(): void {
  pickerOpen.value = true
}

function onItemPicked(entry: SrdEntry, separate: boolean): void {
  const item = equipmentEntryToInventory(entry)
  const existing = props.data.inventory.find((row) => row.ref === entry.ref)
  if (existing && !separate) {
    existing.qty = Math.min(999, existing.qty + item.qty)
  } else {
    props.data.inventory.push(item)
  }
  pickerOpen.value = false
}

function addManualItem(): void {
  const item = createManualInventoryItem()
  item.name = 'Новый предмет'
  props.data.inventory.push(item)
}

function removeItem(index: number): void {
  props.data.inventory.splice(index, 1)
}

function setCategory(item: InventoryItem, event: Event): void {
  const value = (event.target as HTMLSelectElement).value
  if (
    value === 'weapon' ||
    value === 'armor' ||
    value === 'shield' ||
    value === 'gear' ||
    value === 'other'
  ) {
    item.category = value
    if (value === 'armor' || value === 'shield') {
      if (!item.armor || item.armor.base_ac <= 0) {
        item.armor = { base_ac: value === 'shield' ? 2 : 10, max_dex: null, strength_req: null }
      }
    } else {
      item.armor = null
    }
  }
}

function setQty(item: InventoryItem, event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  item.qty = Number.isFinite(value) ? Math.min(999, Math.max(1, Math.round(value))) : 1
}

function setWeight(item: InventoryItem, event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  item.weight = Number.isFinite(value) ? Math.min(10000, Math.max(0, value)) : 0
}

function setArmorBase(item: InventoryItem, event: Event): void {
  if (!item.armor) item.armor = { base_ac: 10, max_dex: null, strength_req: null }
  const value = Number((event.target as HTMLInputElement).value)
  item.armor.base_ac = Number.isFinite(value)
    ? Math.min(30, Math.max(1, Math.round(value)))
    : 10
}

function setArmorOptional(
  item: InventoryItem,
  key: 'max_dex' | 'strength_req',
  event: Event,
): void {
  if (!item.armor) item.armor = { base_ac: 10, max_dex: null, strength_req: null }
  const raw = (event.target as HTMLInputElement).value
  if (raw === '') {
    item.armor[key] = null
    return
  }
  const value = Number(raw)
  if (!Number.isFinite(value)) return
  const max = key === 'max_dex' ? 10 : 30
  item.armor[key] = Math.min(max, Math.max(0, Math.round(value)))
}
</script>

<template>
  <div class="space-y-4">
    <section class="card space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-base font-semibold">Инвентарь</h2>
          <p class="text-xs text-muted">Общий вес: {{ totalWeight }} фнт.</p>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button type="button" class="btn btn-secondary btn-sm" @click="addFromSrd">
            + Из SRD
          </button>
          <button type="button" class="btn btn-ghost btn-sm" @click="addManualItem">
            + Вручную
          </button>
        </div>
      </div>
      <p v-if="data.inventory.length === 0" class="text-sm text-muted">
        Инвентарь пуст. Надетые броня и щит автоматически учитываются в классе брони.
      </p>

      <div
        v-for="(item, index) in data.inventory"
        :key="item.id"
        class="space-y-2.5 rounded-control border border-line bg-surface p-3"
      >
        <div class="flex items-start gap-2">
          <input
            v-model="item.name"
            class="input min-w-0 flex-1"
            style="min-height: 38px; padding: 6px 9px"
            maxlength="200"
            placeholder="Название предмета"
            aria-label="Название предмета"
          />
          <span
            v-if="item.ref"
            class="mt-1.5 rounded-chip border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-bold text-accent"
          >
            SRD
          </span>
          <button
            type="button"
            class="btn btn-ghost btn-sm shrink-0"
            :aria-label="`Удалить предмет ${item.name}`"
            @click="removeItem(index)"
          >
            ✕
          </button>
        </div>

        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Количество</label>
            <input
              type="number"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              min="1"
              max="999"
              :value="item.qty"
              @input="setQty(item, $event)"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Вес за шт., фнт.</label>
            <input
              type="number"
              class="input"
              style="min-height: 38px; padding: 6px 8px"
              min="0"
              step="0.1"
              :value="item.weight"
              @input="setWeight(item, $event)"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Категория</label>
            <select
              class="input"
              style="min-height: 38px; padding: 6px 26px 6px 8px"
              :value="item.category"
              @change="setCategory(item, $event)"
            >
              <option value="weapon">Оружие</option>
              <option value="armor">Броня</option>
              <option value="shield">Щит</option>
              <option value="gear">Снаряжение</option>
              <option value="other">Прочее</option>
            </select>
          </div>
          <div class="flex items-end pb-2">
            <label class="flex cursor-pointer items-center gap-2 text-xs font-semibold">
              <input v-model="item.equipped" type="checkbox" class="checkbox" />
              Надето
            </label>
          </div>
        </div>

        <div
          v-if="item.category === 'armor' || item.category === 'shield'"
          class="grid grid-cols-3 gap-2 rounded-control border border-line bg-raised p-2"
        >
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Базовый AC</label>
            <input
              type="number"
              class="input"
              style="min-height: 36px; padding: 4px 6px"
              min="1"
              max="30"
              :value="item.armor?.base_ac ?? 10"
              @input="setArmorBase(item, $event)"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Макс. ЛОВ</label>
            <input
              type="number"
              class="input"
              style="min-height: 36px; padding: 4px 6px"
              min="0"
              max="10"
              placeholder="—"
              :value="item.armor?.max_dex ?? ''"
              @input="setArmorOptional(item, 'max_dex', $event)"
            />
          </div>
          <div class="field">
            <label class="text-[11px] font-semibold text-muted">Треб. сила</label>
            <input
              type="number"
              class="input"
              style="min-height: 36px; padding: 4px 6px"
              min="0"
              max="30"
              placeholder="—"
              :value="item.armor?.strength_req ?? ''"
              @input="setArmorOptional(item, 'strength_req', $event)"
            />
          </div>
        </div>

        <div class="field">
          <label class="text-[11px] font-semibold text-muted">Заметки</label>
          <input
            v-model="item.notes"
            class="input"
            style="min-height: 38px; padding: 6px 8px"
            maxlength="1000"
          />
        </div>
      </div>
    </section>

    <SrdPicker
      v-if="pickerOpen"
      :open="true"
      :ruleset-code="rulesetCode"
      :kinds="['equipment']"
      title="Добавить снаряжение из SRD"
      :allow-separate="true"
      separate-label="Добавить отдельно"
      @close="pickerOpen = false"
      @select="onItemPicked"
    />
  </div>
</template>
