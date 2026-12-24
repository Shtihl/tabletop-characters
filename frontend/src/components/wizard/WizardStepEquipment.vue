<script setup lang="ts">
import { computed, ref } from 'vue'

import SrdPicker from '@/components/srd/SrdPicker.vue'
import {
  equipmentEntryToInventory,
  type InventoryItem,
} from '@/shared/dnd'
import type { SrdEntry, SrdKind, SrdOption, SrdOptionGroup } from '@/shared/srd'
import {
  backgroundDataOf,
  classDataOf,
  equipmentForClass,
  findEntryByRef,
  type WizardDraft,
  type WizardSrdBundle,
} from '@/shared/wizard'

const props = defineProps<{
  draft: WizardDraft
  srd: WizardSrdBundle
}>()

const pickerOpen = ref(false)
const EQUIPMENT_KINDS: SrdKind[] = ['equipment']

const classEntry = computed(() => findEntryByRef(props.srd.classes, props.draft.class_ref))
const classData = computed(() => classDataOf(classEntry.value))
const backgroundEntry = computed(() =>
  findEntryByRef(props.srd.backgrounds, props.draft.background_ref),
)
const backgroundData = computed(() => backgroundDataOf(backgroundEntry.value))

const is2024 = computed(() => props.draft.system === 'dnd5e-2024')

const classEquipment = computed(() => classData.value?.starting_equipment ?? null)
const classFixed = computed(() => classEquipment.value?.fixed ?? [])
const classGroups = computed<SrdOptionGroup[]>(() => classEquipment.value?.groups ?? [])

const backgroundFixed = computed(() =>
  !is2024.value ? (backgroundData.value?.equipment?.fixed ?? []) : [],
)
const backgroundGold = computed(() =>
  !is2024.value ? Number(backgroundData.value?.equipment?.gold ?? 0) : 0,
)
const backgroundGroup = computed<SrdOptionGroup | null>(() => {
  if (!is2024.value) return null
  return backgroundData.value?.equipment?.groups?.[0] ?? null
})

const masteryInfo = computed(() => {
  if (!is2024.value) return { needed: 0, allowed: [] as string[] }
  const data = classData.value
  if (!data) return { needed: 0, allowed: [] as string[] }
  return {
    needed: Number(data.weapon_mastery ?? 0),
    allowed: equipmentForClass(data, props.srd.equipment).weaponMasteries,
  }
})

const manualInventory = computed(() => props.draft.manual_inventory ?? [])

function setGroupOption(group: SrdOptionGroup, optionKey: string, prefix = ''): void {
  if (prefix === 'bg:') {
    props.draft.background_equipment_option = optionKey
  } else {
    props.draft.equipment_choices = {
      ...props.draft.equipment_choices,
      [group.key]: optionKey,
    }
  }
  const slotPrefix = `${prefix}${group.key}:`
  const next: Record<string, string[]> = {}
  for (const [key, value] of Object.entries(props.draft.slot_choices)) {
    if (!key.startsWith(slotPrefix)) next[key] = value
  }
  props.draft.slot_choices = next
}

function selectedOption(group: SrdOptionGroup, prefix = ''): SrdOption | null {
  const choice =
    prefix === 'bg:'
      ? props.draft.background_equipment_option
      : (props.draft.equipment_choices[group.key] ?? null)
  if (!choice || choice === 'manual') return null
  return group.options.find((option) => option.key === choice) ?? null
}

function selectedChoice(group: SrdOptionGroup, prefix = ''): string {
  if (prefix === 'bg:') return props.draft.background_equipment_option ?? ''
  return props.draft.equipment_choices[group.key] ?? ''
}

function slotValues(prefix: string, groupKey: string, slotIndex: number): string[] {
  return props.draft.slot_choices[`${prefix}${groupKey}:${slotIndex}`] ?? []
}

function toggleSlotChoice(
  prefix: string,
  groupKey: string,
  slotIndex: number,
  slug: string,
  choose: number,
): void {
  const key = `${prefix}${groupKey}:${slotIndex}`
  const current = [...(props.draft.slot_choices[key] ?? [])]
  const limit = Math.max(1, Number(choose) || 1)
  if (current.includes(slug)) {
    props.draft.slot_choices = {
      ...props.draft.slot_choices,
      [key]: current.filter((item) => item !== slug),
    }
    return
  }
  if (current.length >= limit) return
  props.draft.slot_choices = {
    ...props.draft.slot_choices,
    [key]: [...current, slug],
  }
}

function setSingleSlotChoice(
  prefix: string,
  groupKey: string,
  slotIndex: number,
  event: Event,
): void {
  const slug = (event.target as HTMLSelectElement).value
  const key = `${prefix}${groupKey}:${slotIndex}`
  props.draft.slot_choices = {
    ...props.draft.slot_choices,
    [key]: slug ? [slug] : [],
  }
}

function toggleMastery(mastery: string): void {
  const needed = masteryInfo.value.needed
  if (!needed) return
  if (props.draft.weapon_mastery.includes(mastery)) {
    props.draft.weapon_mastery = props.draft.weapon_mastery.filter((item) => item !== mastery)
    return
  }
  if (props.draft.weapon_mastery.length >= needed) return
  props.draft.weapon_mastery = [...props.draft.weapon_mastery, mastery]
}

function onPickItem(entry: SrdEntry, _separate: boolean): void {
  const existing = props.draft.manual_inventory.find((item) => item.ref === entry.ref)
  if (existing) {
    existing.qty = Math.min(999, existing.qty + 1)
  } else {
    props.draft.manual_inventory.push(equipmentEntryToInventory(entry))
  }
  pickerOpen.value = false
}

function setQty(item: InventoryItem, event: Event): void {
  const raw = Number((event.target as HTMLInputElement).value)
  item.qty = Number.isFinite(raw) ? Math.min(999, Math.max(1, Math.round(raw))) : 1
}

function changeQty(item: InventoryItem, delta: number): void {
  item.qty = Math.min(999, Math.max(1, item.qty + delta))
}

function removeManual(index: number): void {
  props.draft.manual_inventory.splice(index, 1)
}
</script>

<template>
  <div class="space-y-4">
    <div
      v-if="!classData"
      class="rounded-control border border-line bg-surface p-4 text-sm text-muted"
    >
      Сначала выберите класс — его стартовое снаряжение появится здесь.
    </div>

    <template v-else>
      <div
        v-if="classFixed.length"
        class="rounded-control border border-line bg-surface p-3"
      >
        <p class="text-xs font-semibold uppercase tracking-wide text-muted">
          Класс {{ classEntry?.name }} даёт сразу
        </p>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <span
            v-for="item in classFixed"
            :key="`${item.slug}-${item.qty}`"
            class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted"
          >
            {{ item.name }}<template v-if="item.qty > 1"> ×{{ item.qty }}</template>
          </span>
        </div>
      </div>

      <section
        v-for="group in classGroups"
        :key="group.key"
        class="rounded-control border border-line bg-surface p-3"
      >
        <h3 class="text-sm font-semibold">
          {{ group.desc || 'Вариант стартового снаряжения' }}
        </h3>
        <p class="mt-0.5 text-xs text-muted">
          Выберите один вариант ({{ group.choose || 1 }}).
        </p>
        <div class="mt-2 grid gap-2">
          <button
            v-for="option in group.options"
            :key="option.key"
            type="button"
            class="rounded-control border p-3 text-left transition-colors"
            :class="
              selectedChoice(group) === option.key
                ? 'border-accent bg-accent/5 ring-1 ring-accent/30'
                : 'border-line bg-surface hover:border-line-strong'
            "
            :aria-pressed="selectedChoice(group) === option.key"
            @click="setGroupOption(group, option.key)"
          >
            <span class="flex items-start gap-2">
              <span
                class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold"
                :class="
                  selectedChoice(group) === option.key
                    ? 'border-accent bg-accent text-accent-contrast'
                    : 'border-line-strong text-transparent'
                "
                aria-hidden="true"
              >
                ✓
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex flex-wrap items-center gap-2">
                  <span class="text-xs font-semibold uppercase tracking-wide text-muted">
                    {{ option.key }}
                  </span>
                  <span class="text-sm font-medium leading-snug">{{ option.label }}</span>
                </span>
                <span v-if="option.items?.length" class="mt-1.5 flex flex-wrap gap-1.5">
                  <span
                    v-for="item in option.items"
                    :key="`${option.key}-${item.slug}`"
                    class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] text-muted"
                  >
                    {{ item.name }}<template v-if="item.qty > 1"> ×{{ item.qty }}</template>
                  </span>
                </span>
                <span v-if="option.gold > 0" class="mt-1.5 block text-xs font-semibold text-accent">
                  + {{ option.gold }} зм
                </span>
              </span>
            </span>
          </button>

          <button
            type="button"
            class="rounded-control border p-3 text-left transition-colors"
            :class="
              selectedChoice(group) === 'manual'
                ? 'border-accent bg-accent/5 ring-1 ring-accent/30'
                : 'border-line bg-surface hover:border-line-strong'
            "
            :aria-pressed="selectedChoice(group) === 'manual'"
            @click="setGroupOption(group, 'manual')"
          >
            <span class="flex items-start gap-2">
              <span
                class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold"
                :class="
                  selectedChoice(group) === 'manual'
                    ? 'border-accent bg-accent text-accent-contrast'
                    : 'border-line-strong text-transparent'
                "
                aria-hidden="true"
              >
                ✓
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium">Собрать вручную</span>
                <span class="mt-0.5 block text-xs text-muted">
                  Добавьте предметы из SRD или впишите их в разделе ниже.
                </span>
              </span>
            </span>
          </button>
        </div>

        <div
          v-if="selectedOption(group)"
          class="mt-3 space-y-3 border-t border-line pt-3"
        >
          <div
            v-for="(slot, slotIndex) in selectedOption(group)!.slots"
            :key="`${group.key}-slot-${slotIndex}`"
            class="space-y-1.5"
          >
            <p class="text-xs font-semibold text-muted">
              {{ slot.label }}
              <span class="font-normal">
                (выбрано {{ slotValues('', group.key, slotIndex).length }} из
                {{ Math.max(1, Number(slot.choose || 1)) }})
              </span>
            </p>
            <template v-if="Math.max(1, Number(slot.choose || 1)) === 1">
              <label class="sr-only" :for="`slot-${group.key}-${slotIndex}`">
                {{ slot.label }}
              </label>
              <select
                :id="`slot-${group.key}-${slotIndex}`"
                class="input"
                style="min-height: 40px; padding: 6px 32px 6px 10px"
                :value="slotValues('', group.key, slotIndex)[0] ?? ''"
                @change="setSingleSlotChoice('', group.key, slotIndex, $event)"
              >
                <option value="">Выберите предмет…</option>
                <option
                  v-for="choice in slot.options"
                  :key="choice.slug"
                  :value="choice.slug"
                >
                  {{ choice.name }}
                </option>
              </select>
            </template>
            <div v-else class="flex flex-wrap gap-1.5">
              <button
                v-for="choice in slot.options"
                :key="choice.slug"
                type="button"
                class="min-h-[36px] rounded-chip border px-2.5 py-1 text-xs font-semibold"
                :class="
                  slotValues('', group.key, slotIndex).includes(choice.slug)
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line bg-surface text-muted hover:border-line-strong'
                "
                :aria-pressed="slotValues('', group.key, slotIndex).includes(choice.slug)"
                :disabled="
                  !slotValues('', group.key, slotIndex).includes(choice.slug) &&
                  slotValues('', group.key, slotIndex).length >=
                    Math.max(1, Number(slot.choose || 1))
                "
                @click="
                  toggleSlotChoice(
                    '',
                    group.key,
                    slotIndex,
                    choice.slug,
                    Math.max(1, Number(slot.choose || 1)),
                  )
                "
              >
                {{ choice.name }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section
        v-if="is2024 && backgroundGroup"
        class="rounded-control border border-line bg-surface p-3"
      >
        <h3 class="text-sm font-semibold">
          Снаряжение предыстории {{ backgroundEntry?.name }}
        </h3>
        <p class="mt-0.5 text-xs text-muted">
          {{ backgroundGroup.desc || 'Выберите вариант снаряжения предыстории.' }}
        </p>
        <div class="mt-2 grid gap-2">
          <button
            v-for="option in backgroundGroup.options"
            :key="option.key"
            type="button"
            class="rounded-control border p-3 text-left transition-colors"
            :class="
              draft.background_equipment_option === option.key
                ? 'border-accent bg-accent/5 ring-1 ring-accent/30'
                : 'border-line bg-surface hover:border-line-strong'
            "
            :aria-pressed="draft.background_equipment_option === option.key"
            @click="setGroupOption(backgroundGroup, option.key, 'bg:')"
          >
            <span class="flex items-start gap-2">
              <span
                class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold"
                :class="
                  draft.background_equipment_option === option.key
                    ? 'border-accent bg-accent text-accent-contrast'
                    : 'border-line-strong text-transparent'
                "
                aria-hidden="true"
              >
                ✓
              </span>
              <span class="min-w-0 flex-1">
                <span class="flex flex-wrap items-center gap-2">
                  <span class="text-xs font-semibold uppercase tracking-wide text-muted">
                    {{ option.key }}
                  </span>
                  <span class="text-sm font-medium leading-snug">{{ option.label }}</span>
                </span>
                <span v-if="option.items?.length" class="mt-1.5 flex flex-wrap gap-1.5">
                  <span
                    v-for="item in option.items"
                    :key="`${option.key}-${item.slug}`"
                    class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] text-muted"
                  >
                    {{ item.name }}<template v-if="item.qty > 1"> ×{{ item.qty }}</template>
                  </span>
                </span>
                <span v-if="option.gold > 0" class="mt-1.5 block text-xs font-semibold text-accent">
                  + {{ option.gold }} зм
                </span>
              </span>
            </span>
          </button>
          <button
            type="button"
            class="rounded-control border p-3 text-left transition-colors"
            :class="
              draft.background_equipment_option === 'manual'
                ? 'border-accent bg-accent/5 ring-1 ring-accent/30'
                : 'border-line bg-surface hover:border-line-strong'
            "
            :aria-pressed="draft.background_equipment_option === 'manual'"
            @click="setGroupOption(backgroundGroup, 'manual', 'bg:')"
          >
            <span class="flex items-start gap-2">
              <span
                class="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold"
                :class="
                  draft.background_equipment_option === 'manual'
                    ? 'border-accent bg-accent text-accent-contrast'
                    : 'border-line-strong text-transparent'
                "
                aria-hidden="true"
              >
                ✓
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-sm font-medium">Собрать вручную</span>
                <span class="mt-0.5 block text-xs text-muted">
                  Добавьте предметы из SRD или впишите их в разделе ниже.
                </span>
              </span>
            </span>
          </button>
        </div>

        <div
          v-if="selectedOption(backgroundGroup, 'bg:')"
          class="mt-3 space-y-3 border-t border-line pt-3"
        >
          <div
            v-for="(slot, slotIndex) in selectedOption(backgroundGroup, 'bg:')!.slots"
            :key="`bg-${slotIndex}`"
            class="space-y-1.5"
          >
            <p class="text-xs font-semibold text-muted">
              {{ slot.label }}
              <span class="font-normal">
                (выбрано {{ slotValues('bg:', backgroundGroup.key, slotIndex).length }} из
                {{ Math.max(1, Number(slot.choose || 1)) }})
              </span>
            </p>
            <template v-if="Math.max(1, Number(slot.choose || 1)) === 1">
              <label class="sr-only" :for="`bg-slot-${slotIndex}`">{{ slot.label }}</label>
              <select
                :id="`bg-slot-${slotIndex}`"
                class="input"
                style="min-height: 40px; padding: 6px 32px 6px 10px"
                :value="slotValues('bg:', backgroundGroup.key, slotIndex)[0] ?? ''"
                @change="setSingleSlotChoice('bg:', backgroundGroup.key, slotIndex, $event)"
              >
                <option value="">Выберите предмет…</option>
                <option
                  v-for="choice in slot.options"
                  :key="choice.slug"
                  :value="choice.slug"
                >
                  {{ choice.name }}
                </option>
              </select>
            </template>
            <div v-else class="flex flex-wrap gap-1.5">
              <button
                v-for="choice in slot.options"
                :key="choice.slug"
                type="button"
                class="min-h-[36px] rounded-chip border px-2.5 py-1 text-xs font-semibold"
                :class="
                  slotValues('bg:', backgroundGroup.key, slotIndex).includes(choice.slug)
                    ? 'border-accent bg-accent/15 text-accent'
                    : 'border-line bg-surface text-muted hover:border-line-strong'
                "
                :aria-pressed="
                  slotValues('bg:', backgroundGroup.key, slotIndex).includes(choice.slug)
                "
                :disabled="
                  !slotValues('bg:', backgroundGroup.key, slotIndex).includes(choice.slug) &&
                  slotValues('bg:', backgroundGroup.key, slotIndex).length >=
                    Math.max(1, Number(slot.choose || 1))
                "
                @click="
                  toggleSlotChoice(
                    'bg:',
                    backgroundGroup.key,
                    slotIndex,
                    choice.slug,
                    Math.max(1, Number(slot.choose || 1)),
                  )
                "
              >
                {{ choice.name }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div
        v-if="!is2024 && backgroundData"
        class="rounded-control border border-line bg-surface p-3"
      >
        <p class="text-xs font-semibold uppercase tracking-wide text-muted">
          Снаряжение предыстории {{ backgroundEntry?.name }}
        </p>
        <div v-if="backgroundFixed.length" class="mt-2 flex flex-wrap gap-1.5">
          <span
            v-for="item in backgroundFixed"
            :key="`${item.slug}-${item.qty}`"
            class="rounded-chip border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted"
          >
            {{ item.name }}<template v-if="item.qty > 1"> ×{{ item.qty }}</template>
          </span>
        </div>
        <p v-if="backgroundGold > 0" class="mt-2 text-xs font-semibold text-accent">
          + {{ backgroundGold }} зм
        </p>
        <p v-if="!backgroundFixed.length && backgroundGold <= 0" class="mt-1 text-xs text-muted">
          Предметов и монет нет.
        </p>
      </div>

      <section v-if="is2024 && masteryInfo.needed > 0" class="rounded-control border border-line bg-surface p-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-semibold">Мастерство оружия</h3>
          <span class="text-xs text-muted">
            Выбрано {{ draft.weapon_mastery.length }} из {{ masteryInfo.needed }}
          </span>
        </div>
        <p class="mt-0.5 text-xs text-muted">
          Выберите {{ masteryInfo.needed }} свойства мастерства, доступные вашему классу.
        </p>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <button
            v-for="mastery in masteryInfo.allowed"
            :key="mastery"
            type="button"
            class="min-h-[38px] rounded-chip border px-3 py-1.5 text-xs font-semibold transition-colors"
            :class="
              draft.weapon_mastery.includes(mastery)
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-line bg-surface text-muted hover:border-line-strong'
            "
            :aria-pressed="draft.weapon_mastery.includes(mastery)"
            :disabled="
              !draft.weapon_mastery.includes(mastery) &&
              draft.weapon_mastery.length >= masteryInfo.needed
            "
            @click="toggleMastery(mastery)"
          >
            {{ mastery }}
          </button>
        </div>
      </section>

      <section class="rounded-control border border-line bg-surface p-3">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold">Добавить снаряжение вручную</h3>
            <p class="mt-0.5 text-xs text-muted">
              Предметы из SRD сохранят ссылку на справочник; произвольные записи попадут в
              инвентарь как ручные.
            </p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" @click="pickerOpen = true">
            + Из SRD
          </button>
        </div>

        <div v-if="manualInventory.length" class="mt-3 space-y-2">
          <div
            v-for="(item, index) in manualInventory"
            :key="item.id"
            class="flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface px-2.5 py-2"
          >
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{{ item.name }}</p>
              <p class="text-[11px] text-muted">
                {{ item.ref ? 'SRD' : 'Вручную' }}
                <template v-if="item.weight > 0"> · {{ item.weight }} фнт.</template>
              </p>
            </div>
            <div class="flex items-center gap-1">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                style="min-width: 34px; min-height: 34px; padding: 4px 8px"
                :aria-label="`Уменьшить количество ${item.name}`"
                @click="changeQty(item, -1)"
              >
                −
              </button>
              <input
                type="number"
                class="input w-16"
                style="min-height: 34px; padding: 4px 6px; text-align: center"
                min="1"
                max="999"
                step="1"
                :value="item.qty"
                :aria-label="`Количество ${item.name}`"
                @change="setQty(item, $event)"
              />
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                style="min-width: 34px; min-height: 34px; padding: 4px 8px"
                :aria-label="`Увеличить количество ${item.name}`"
                @click="changeQty(item, 1)"
              >
                +
              </button>
            </div>
            <button
              type="button"
              class="btn btn-ghost btn-sm text-danger"
              :aria-label="`Удалить ${item.name}`"
              @click="removeManual(index)"
            >
              Удалить
            </button>
          </div>
        </div>

        <div class="field mt-3">
          <label class="text-xs font-semibold text-muted" for="wizard-equipment-notes">
            Произвольные предметы (по одному в строке, можно «Кинжал ×2»)
          </label>
          <textarea
            id="wizard-equipment-notes"
            v-model="draft.equipment_notes"
            class="input min-h-[92px] resize-y"
            maxlength="2000"
            rows="3"
            placeholder="Например: Кинжал ×2&#10;Верёвка пеньковая"
          ></textarea>
        </div>
      </section>
    </template>

    <SrdPicker
      v-if="pickerOpen"
      :open="true"
      :ruleset-code="draft.system"
      :kinds="EQUIPMENT_KINDS"
      title="Добавить снаряжение из SRD"
      @close="pickerOpen = false"
      @select="onPickItem"
    />
  </div>
</template>
