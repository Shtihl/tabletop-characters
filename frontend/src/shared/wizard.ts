import {
  ABILITY_KEYS,
  AVATAR_PALETTE,
  EMPTY_ABILITIES,
  HIT_DIE_SIDES,
  SKILL_KEYS,
  ZERO_BONUSES,
  abilityModifier,
  deterministicAvatarColor,
  emptyDndData,
  emptySkills,
  equipmentEntryToInventory,
  spellEntryToSpell,
  uid,
  type AbilityBonuses,
  type AbilityKey,
  type AbilityScores,
  type Background,
  type ClassEntry,
  type DndSheet,
  type Feature,
  type InventoryItem,
  type Proficiencies,
  type Species,
  type Spell,
} from './dnd'
import type {
  SrdBackgroundData,
  SrdClassData,
  SrdEntry,
  SrdEquipmentData,
  SrdFeatData,
  SrdSpeciesData,
  SrdSpellData,
  SrdSpellcasting,
  SrdSubclassData,
  SrdSubspeciesData,
} from './srd'

export type DndRulesetCode = 'dnd5e-2024' | 'dnd5e-2014'
export type WizardStepId =
  | 'system'
  | 'class'
  | 'species'
  | 'background'
  | 'abilities'
  | 'skills'
  | 'equipment'
  | 'spells'
  | 'finish'
export type AbilityMethod = 'point_buy' | 'standard_array' | 'manual'

export const WIZARD_DRAFT_PREFIX = 'tc:wizard'
export const POINT_BUY_BUDGET = 27
export const POINT_BUY_COST: Record<number, number> = {
  8: 0,
  9: 1,
  10: 2,
  11: 3,
  12: 4,
  13: 5,
  14: 7,
  15: 9,
}
export const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8]
export const DEFAULT_LANGUAGES = [
  'Общий',
  'Эльфийский',
  'Дварфийский',
  'Драконий',
  'Гномий',
  'Полуросличий',
  'Орочий',
  'Инфернальный',
  'Небесный',
  'Гоблинский',
]

export interface WizardDraft {
  version: 1
  user_id: string
  system: DndRulesetCode
  step: WizardStepId
  updated_at: string
  name: string
  avatar_color: string
  alignment: string
  notes: string
  class_ref: string | null
  subclass_ref: string | null
  species_ref: string | null
  subspecies_ref: string | null
  species_size: '' | 'Small' | 'Medium'
  background_ref: string | null
  ability_method: AbilityMethod
  base_abilities: AbilityScores
  background_bonus_mode: '2+1' | '1+1+1'
  background_bonuses: AbilityBonuses
  species_bonus_choices: Partial<Record<AbilityKey, number>>
  class_skills: string[]
  class_tools: string[]
  tool_choices: string[]
  languages_chosen: string[]
  equipment_choices: Record<string, string>
  slot_choices: Record<string, string[]>
  background_equipment_option: string | null
  equipment_notes: string
  manual_inventory: InventoryItem[]
  weapon_mastery: string[]
  cantrips: string[]
  spells: string[]
}

export interface WizardSrdBundle {
  classes: SrdEntry[]
  subclasses: SrdEntry[]
  species: SrdEntry[]
  subspecies: SrdEntry[]
  backgrounds: SrdEntry[]
  feats: SrdEntry[]
  spells: SrdEntry[]
  equipment: SrdEntry[]
}

export function emptySrdBundle(): WizardSrdBundle {
  return {
    classes: [],
    subclasses: [],
    species: [],
    subspecies: [],
    backgrounds: [],
    feats: [],
    spells: [],
    equipment: [],
  }
}

export function defaultBaseAbilities(method: AbilityMethod): AbilityScores {
  if (method === 'point_buy') {
    return { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }
  }
  if (method === 'standard_array') {
    return { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 }
  }
  return { ...EMPTY_ABILITIES }
}

export function wizardDraftKey(userId: string, system: DndRulesetCode): string {
  return `${WIZARD_DRAFT_PREFIX}:${userId}:${system}`
}

export function createEmptyDraft(
  userId: string,
  system: DndRulesetCode = 'dnd5e-2024',
): WizardDraft {
  return {
    version: 1,
    user_id: userId,
    system,
    step: 'system',
    updated_at: new Date().toISOString(),
    name: '',
    avatar_color: AVATAR_PALETTE[0]!,
    alignment: '',
    notes: '',
    class_ref: null,
    subclass_ref: null,
    species_ref: null,
    subspecies_ref: null,
    species_size: '',
    background_ref: null,
    ability_method: 'point_buy',
    base_abilities: defaultBaseAbilities('point_buy'),
    background_bonus_mode: '2+1',
    background_bonuses: { ...ZERO_BONUSES },
    species_bonus_choices: {},
    class_skills: [],
    class_tools: [],
    tool_choices: [],
    languages_chosen: [],
    equipment_choices: {},
    slot_choices: {},
    background_equipment_option: null,
    equipment_notes: '',
    manual_inventory: [],
    weapon_mastery: [],
    cantrips: [],
    spells: [],
  }
}

export function isDndRuleset(code: unknown): code is DndRulesetCode {
  return code === 'dnd5e-2024' || code === 'dnd5e-2014'
}

export function loadWizardDraft(
  userId: string,
  system: DndRulesetCode,
): WizardDraft | null {
  try {
    const raw = localStorage.getItem(wizardDraftKey(userId, system))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<WizardDraft> | null
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null
    if (parsed.system !== system || parsed.user_id !== userId) return null
    const base = createEmptyDraft(userId, system)
    const merged: WizardDraft = {
      ...base,
      ...parsed,
      user_id: userId,
      system,
      base_abilities: { ...base.base_abilities, ...(parsed.base_abilities ?? {}) },
      background_bonuses: { ...base.background_bonuses, ...(parsed.background_bonuses ?? {}) },
      species_bonus_choices: { ...(parsed.species_bonus_choices ?? {}) },
      class_skills: Array.isArray(parsed.class_skills) ? parsed.class_skills : [],
      class_tools: Array.isArray(parsed.class_tools) ? parsed.class_tools : [],
      tool_choices: Array.isArray(parsed.tool_choices) ? parsed.tool_choices : [],
      languages_chosen: Array.isArray(parsed.languages_chosen) ? parsed.languages_chosen : [],
      equipment_choices: { ...(parsed.equipment_choices ?? {}) },
      slot_choices: normalizeSlotChoices(parsed.slot_choices),
      manual_inventory: normalizeManualInventory(parsed.manual_inventory),
      weapon_mastery: Array.isArray(parsed.weapon_mastery) ? parsed.weapon_mastery : [],
      cantrips: Array.isArray(parsed.cantrips) ? parsed.cantrips : [],
      spells: Array.isArray(parsed.spells) ? parsed.spells : [],
      avatar_color:
        typeof parsed.avatar_color === 'string' && AVATAR_PALETTE.includes(parsed.avatar_color)
          ? parsed.avatar_color
          : base.avatar_color,
    }
    return merged
  } catch {
    return null
  }
}

function normalizeSlotChoices(raw: unknown): Record<string, string[]> {
  const result: Record<string, string[]> = {}
  if (!raw || typeof raw !== 'object') return result
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string') {
      result[key] = value ? [value] : []
    } else if (Array.isArray(value)) {
      result[key] = value.filter((item): item is string => typeof item === 'string' && Boolean(item))
    }
  }
  return result
}

function normalizeManualInventory(raw: unknown): InventoryItem[] {
  if (!Array.isArray(raw)) return []
  const categories: InventoryItem['category'][] = ['weapon', 'armor', 'shield', 'gear', 'other']
  const result: InventoryItem[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = item as Partial<InventoryItem>
    const name = typeof row.name === 'string' ? row.name.trim().slice(0, 200) : ''
    if (!name) continue
    const category = categories.includes(row.category as InventoryItem['category'])
      ? (row.category as InventoryItem['category'])
      : 'gear'
    const armor =
      row.armor && typeof row.armor === 'object'
        ? {
            base_ac: Math.max(0, Math.round(Number(row.armor.base_ac ?? 0) || 0)),
            max_dex:
              row.armor.max_dex == null ? null : Math.round(Number(row.armor.max_dex) || 0),
            strength_req:
              row.armor.strength_req == null
                ? null
                : Math.round(Number(row.armor.strength_req) || 0),
          }
        : null
    result.push({
      id: typeof row.id === 'string' && row.id ? row.id : uid(),
      ref: typeof row.ref === 'string' && row.ref ? row.ref : null,
      name,
      qty: Math.min(999, Math.max(1, Math.round(Number(row.qty ?? 1) || 1))),
      weight: Math.max(0, Number(row.weight ?? 0) || 0),
      equipped: Boolean(row.equipped),
      category,
      armor,
      notes: typeof row.notes === 'string' ? row.notes.slice(0, 2000) : '',
    })
  }
  return result.slice(0, 200)
}

export function saveWizardDraft(draft: WizardDraft): void {
  try {
    const payload = { ...draft, updated_at: new Date().toISOString() }
    localStorage.setItem(wizardDraftKey(draft.user_id, draft.system), JSON.stringify(payload))
  } catch {
    // Storage can be unavailable (private mode / quota); the wizard still works in memory.
  }
}

export function clearWizardDraft(userId: string, system: DndRulesetCode): void {
  try {
    localStorage.removeItem(wizardDraftKey(userId, system))
  } catch {
    // Ignore storage failures.
  }
}

export function draftHasChanges(draft: WizardDraft): boolean {
  const base = createEmptyDraft(draft.user_id, draft.system)
  if (draft.step !== base.step) return true
  for (const key of Object.keys(base) as (keyof WizardDraft)[]) {
    if (key === 'updated_at' || key === 'step') continue
    if (JSON.stringify(draft[key]) !== JSON.stringify(base[key])) return true
  }
  return false
}

export function pointBuyUsed(abilities: AbilityScores): number {
  return ABILITY_KEYS.reduce((sum, key) => sum + (POINT_BUY_COST[abilities[key]] ?? 0), 0)
}

export function pointBuyRemaining(abilities: AbilityScores): number {
  return POINT_BUY_BUDGET - pointBuyUsed(abilities)
}

export function isStandardArray(abilities: AbilityScores): boolean {
  const values = ABILITY_KEYS.map((key) => abilities[key]).sort((a, b) => a - b)
  const expected = [...STANDARD_ARRAY].sort((a, b) => a - b)
  return values.every((value, index) => value === expected[index])
}

export function findEntryByRef(entries: SrdEntry[], ref: string | null): SrdEntry | null {
  if (!ref) return null
  return entries.find((entry) => entry.ref === ref) ?? null
}

export function findEntryBySlug(entries: SrdEntry[], slug: string): SrdEntry | null {
  return entries.find((entry) => entry.slug === slug) ?? null
}

export function classDataOf(entry: SrdEntry | null): SrdClassData | null {
  return entry ? (entry.data as SrdClassData) : null
}

export function subclassDataOf(entry: SrdEntry | null): SrdSubclassData | null {
  return entry ? (entry.data as SrdSubclassData) : null
}

export function speciesDataOf(entry: SrdEntry | null): SrdSpeciesData | null {
  return entry ? (entry.data as SrdSpeciesData) : null
}

export function subspeciesDataOf(entry: SrdEntry | null): SrdSubspeciesData | null {
  return entry ? (entry.data as SrdSubspeciesData) : null
}

export function backgroundDataOf(entry: SrdEntry | null): SrdBackgroundData | null {
  return entry ? (entry.data as SrdBackgroundData) : null
}

export function isOneOfKeys(value: string): value is AbilityKey {
  return (ABILITY_KEYS as string[]).includes(value)
}

export function speciesBonuses(
  draft: WizardDraft,
  speciesEntry: SrdEntry | null,
  subspeciesEntry: SrdEntry | null,
): AbilityBonuses {
  const bonuses: AbilityBonuses = { ...ZERO_BONUSES }
  if (draft.system !== 'dnd5e-2014') return bonuses
  const speciesData = speciesDataOf(speciesEntry)
  const subspeciesData = subspeciesDataOf(subspeciesEntry)
  for (const key of ABILITY_KEYS) {
    bonuses[key] =
      Number(speciesData?.ability_bonuses?.[key] ?? 0) +
      Number(subspeciesData?.ability_bonuses?.[key] ?? 0) +
      Number(draft.species_bonus_choices[key] ?? 0)
  }
  return bonuses
}

export function backgroundBonusesOf(draft: WizardDraft): AbilityBonuses {
  if (draft.system !== 'dnd5e-2024') return { ...ZERO_BONUSES }
  const bonuses = { ...ZERO_BONUSES }
  for (const key of ABILITY_KEYS) bonuses[key] = Number(draft.background_bonuses[key] ?? 0)
  return bonuses
}

export function finalAbilities(
  draft: WizardDraft,
  srd: WizardSrdBundle,
): AbilityScores {
  const speciesEntry = findEntryByRef(srd.species, draft.species_ref)
  const subspeciesEntry = findEntryByRef(srd.subspecies, draft.subspecies_ref)
  const sBonus = speciesBonuses(draft, speciesEntry, subspeciesEntry)
  const bBonus = backgroundBonusesOf(draft)
  const result = { ...draft.base_abilities }
  for (const key of ABILITY_KEYS) {
    result[key] = Number(draft.base_abilities[key] ?? 0) + sBonus[key] + bBonus[key]
  }
  return result
}

export function levelOneCasterData(classData: SrdClassData | null): SrdSpellcasting | null {
  const sc = classData?.spellcasting
  if (!sc) return null
  if (sc.type === 'none' || sc.level > 1) return null
  return sc
}

export function spellLimits(
  system: DndRulesetCode,
  classData: SrdClassData | null,
  abilities: AbilityScores,
): { cantrips: number; spells: number; mode: string } | null {
  const sc = levelOneCasterData(classData)
  if (!sc || !classData) return null
  const one = sc.level_one
  const cantrips = Math.max(0, Number(one?.cantrips ?? 0))
  let spells = one?.spells ?? null
  if (spells == null) {
    const mod = abilityModifier(abilities[sc.ability] ?? 10)
    spells = Math.max(1, mod + 1)
  }
  if (system === 'dnd5e-2014' && classData.slug === 'wizard') spells = 6
  return { cantrips, spells: Math.max(0, Number(spells)), mode: one?.mode ?? 'known' }
}

export function wizardSteps(hasSpells: boolean): WizardStepId[] {
  const steps: WizardStepId[] = [
    'system',
    'class',
    'species',
    'background',
    'abilities',
    'skills',
    'equipment',
  ]
  if (hasSpells) steps.push('spells')
  steps.push('finish')
  return steps
}

export function wizardStepTitle(step: WizardStepId): string {
  const map: Record<WizardStepId, string> = {
    system: 'Система',
    class: 'Класс и подкласс',
    species: 'Вид и происхождение',
    background: 'Предыстория',
    abilities: 'Характеристики',
    skills: 'Навыки и владения',
    equipment: 'Стартовое снаряжение',
    spells: 'Заклинания',
    finish: 'Имя и заметки',
  }
  return map[step]
}

export function backgroundAbilityChoices(entry: SrdEntry | null): AbilityKey[] {
  const data = backgroundDataOf(entry)
  if (!data) return []
  return data.ability_scores.filter(isOneOfKeys)
}

export function defaultBackgroundBonuses(
  mode: '2+1' | '1+1+1',
  choices: AbilityKey[],
): AbilityBonuses {
  const bonuses: AbilityBonuses = { ...ZERO_BONUSES }
  if (mode === '1+1+1') {
    for (const key of choices.slice(0, 3)) bonuses[key] = 1
    return bonuses
  }
  if (choices[0]) bonuses[choices[0]] = 2
  if (choices[1]) bonuses[choices[1]] = 1
  return bonuses
}

function cleanToolName(value: string): string {
  return value.replace(/^Tool:\s*/i, '').trim()
}

function cleanEquipmentOption(value: string | null): Background['equipment_option'] {
  if (value === 'A' || value === 'B' || value === 'C' || value === 'manual') return value
  return null
}

function slugFromRef(ref: string | null | undefined): string {
  if (!ref) return ''
  const parts = ref.split(':')
  return parts.length >= 3 ? parts[2]! : ref
}

export function parseManualItems(text: string): { name: string; qty: number }[] {
  const rows: { name: string; qty: number }[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const match = line.match(/^(.*?)(?:\s*[xх×*]\s*(\d{1,3}))?$/i)
    const name = (match?.[1] ?? line).trim().slice(0, 200)
    if (!name) continue
    const qty = Math.min(999, Math.max(1, Number(match?.[2] ?? 1)))
    rows.push({ name, qty })
  }
  return rows
}

export interface WizardBuildResult {
  data: DndSheet
  name: string
  errors: string[]
}

export function buildWizardCharacter(
  draft: WizardDraft,
  srd: WizardSrdBundle,
): WizardBuildResult {
  const errors: string[] = []
  const name = draft.name.trim()
  if (!name) errors.push('Введите имя персонажа')
  if (name.length > 100) errors.push('Имя не должно превышать 100 символов')

  const classEntry = findEntryByRef(srd.classes, draft.class_ref)
  const classData = classDataOf(classEntry)
  if (!classEntry || !classData) {
    errors.push('Выберите класс')
    return { data: emptyDndData(), name, errors }
  }
  const speciesEntry = findEntryByRef(srd.species, draft.species_ref)
  const speciesData = speciesDataOf(speciesEntry)
  const rawSubspeciesEntry = findEntryByRef(srd.subspecies, draft.subspecies_ref)
  const rawSubspeciesData = subspeciesDataOf(rawSubspeciesEntry)
  const subspeciesEntry =
    rawSubspeciesData && speciesData && rawSubspeciesData.species_slug === speciesData.slug
      ? rawSubspeciesEntry
      : null
  const subspeciesData = subspeciesDataOf(subspeciesEntry)
  const backgroundEntry = findEntryByRef(srd.backgrounds, draft.background_ref)
  const backgroundData = backgroundDataOf(backgroundEntry)

  const abilities = finalAbilities(draft, srd)
  for (const key of ABILITY_KEYS) {
    if (!Number.isInteger(abilities[key]) || abilities[key] < 1 || abilities[key] > 30) {
      errors.push('Характеристики должны быть от 1 до 30')
      break
    }
  }

  let subclass: { ref: string | null; name: string } | null = null
  if (draft.subclass_ref) {
    const subclassEntry = findEntryByRef(srd.subclasses, draft.subclass_ref)
    const subclassData = subclassDataOf(subclassEntry)
    if (
      subclassEntry &&
      subclassData &&
      subclassData.class_slug === classData.slug &&
      (draft.system === 'dnd5e-2014' ? subclassData.subclass_level <= 1 : false)
    ) {
      subclass = { ref: subclassEntry.ref, name: subclassEntry.name }
    }
  }

  const sc = levelOneCasterData(classData)
  const classEntryOut: ClassEntry = {
    ref: classEntry.ref,
    name: classEntry.name,
    level: 1,
    hit_die: classData.hit_die,
    subclass,
    weapon_mastery:
      draft.system === 'dnd5e-2024' ? draft.weapon_mastery.slice(0, 10) : [],
    spellcasting_ability:
      sc && (sc.ability === 'int' || sc.ability === 'wis' || sc.ability === 'cha')
        ? sc.ability
        : null,
    notes: '',
  }

  // Species snapshot
  let species: Species | null = null
  if (speciesEntry && speciesData) {
    const sizeRaw = speciesData.size_options?.length
      ? draft.species_size || speciesData.size
      : speciesData.size
    const size: Species['size'] =
      sizeRaw === 'Small' || sizeRaw === 'Medium' ? sizeRaw : ''
    const traits = [
      ...(speciesData.traits ?? []).map((trait) => trait.name),
      ...(subspeciesData?.traits ?? []).map((trait) => trait.name),
    ].filter(Boolean)
    species = {
      ref: speciesEntry.ref,
      name: speciesEntry.name,
      lineage: subspeciesEntry?.name ?? '',
      size,
      speed: Number(speciesData.speed ?? 0) || 0,
      ability_bonuses:
        draft.system === 'dnd5e-2014'
          ? speciesBonuses(draft, speciesEntry, subspeciesEntry)
          : { ...ZERO_BONUSES },
      traits: traits.slice(0, 50),
      notes: '',
    }
  }

  // Class skill choices and background skills
  const skills = emptySkills()
  const bgSkills = (backgroundData?.skill_proficiencies ?? []).filter((skill) =>
    (SKILL_KEYS as string[]).includes(skill),
  )
  for (const skill of bgSkills) skills[skill as (typeof SKILL_KEYS)[number]] = 'proficient'
  for (const skill of draft.class_skills) {
    if ((SKILL_KEYS as string[]).includes(skill)) {
      skills[skill as (typeof SKILL_KEYS)[number]] = 'proficient'
    }
  }

  // Proficiencies
  const toolProf = [
    ...(classData.proficiencies?.tools ?? []),
    ...draft.class_tools.map(cleanToolName),
    ...(backgroundData?.tool_proficiencies ?? []).map(cleanToolName),
    ...draft.tool_choices.map(cleanToolName),
  ]
  const languages = [
    ...(speciesData?.languages ?? []),
    ...draft.languages_chosen.map((value) => value.trim()).filter(Boolean),
  ]
  const proficiencies: Proficiencies = {
    armor: [...(classData.proficiencies?.armor ?? [])].slice(0, 50),
    weapons: [...(classData.proficiencies?.weapons ?? [])].slice(0, 50),
    tools: Array.from(new Set(toolProf.filter(Boolean))).slice(0, 50),
    languages: Array.from(new Set(languages.filter(Boolean))).slice(0, 50),
  }

  // Equipment
  const eqBySlug = new Map<string, SrdEntry>()
  for (const entry of srd.equipment) eqBySlug.set(entry.slug, entry)
  const inventory: InventoryItem[] = []
  const addInventory = (item: InventoryItem): void => {
    if (inventory.length >= 200) return
    if (item.ref) {
      const existing = inventory.find((row) => row.ref === item.ref)
      if (existing) {
        existing.qty = Math.min(999, existing.qty + item.qty)
        return
      }
    } else if (item.name === 'Золото (зм)') {
      const existing = inventory.find((row) => row.ref === null && row.name === 'Золото (зм)')
      if (existing) {
        existing.qty = Math.min(999, existing.qty + item.qty)
        return
      }
    } else {
      const existing = inventory.find(
        (row) => row.ref === null && row.name === item.name && row.category === item.category,
      )
      if (existing) {
        existing.qty = Math.min(999, existing.qty + item.qty)
        return
      }
    }
    inventory.push(item)
  }
  const addSlug = (slug: string, qty = 1): void => {
    const entry = eqBySlug.get(slug)
    if (!entry) return
    addInventory(equipmentEntryToInventory(entry, qty))
  }
  const addGold = (gold: number): void => {
    if (gold <= 0) return
    addInventory({
      id: uid(),
      ref: null,
      name: 'Золото (зм)',
      qty: Math.min(999, Math.round(gold)),
      weight: 0,
      equipped: false,
      category: 'gear',
      armor: null,
      notes: 'Монеты',
    })
  }
  const addGroupChoice = (
    groups: { key: string; options: { key: string; items: { slug: string; qty: number }[]; slots: { options: { slug: string }[] }[]; gold: number }[] }[],
    choices: Record<string, string>,
    prefix = '',
  ): void => {
    for (const group of groups) {
      const chosenKey = choices[group.key]
      if (!chosenKey || chosenKey === 'manual') continue
      const option = group.options.find((row) => row.key === chosenKey)
      if (!option) continue
      for (const ref of option.items ?? []) addSlug(ref.slug, Number(ref.qty) || 1)
      for (let index = 0; index < (option.slots ?? []).length; index += 1) {
        const slotKey = `${prefix}${group.key}:${index}`
        for (const slug of draft.slot_choices[slotKey] ?? []) addSlug(slug, 1)
      }
      addGold(Number(option.gold ?? 0))
    }
  }

  const classEquipment = classData.starting_equipment
  for (const ref of classEquipment?.fixed ?? []) addSlug(ref.slug, Number(ref.qty) || 1)
  addGroupChoice(classEquipment?.groups ?? [], draft.equipment_choices)

  if (draft.system === 'dnd5e-2014') {
    for (const ref of backgroundData?.equipment?.fixed ?? []) {
      addSlug(ref.slug, Number(ref.qty) || 1)
    }
    addGroupChoice(backgroundData?.equipment?.groups ?? [], {}, 'bg:')
    addGold(Number(backgroundData?.equipment?.gold ?? 0))
  } else if (backgroundData?.equipment?.groups?.length) {
    const bgChoice = draft.background_equipment_option
    const group = backgroundData.equipment.groups[0]
    if (group && bgChoice && bgChoice !== 'manual') {
      const option = group.options.find((row) => row.key === bgChoice)
      if (option) {
        for (const ref of option.items ?? []) addSlug(ref.slug, Number(ref.qty) || 1)
        for (let index = 0; index < (option.slots ?? []).length; index += 1) {
          for (const slug of draft.slot_choices[`bg:${group.key}:${index}`] ?? []) {
            addSlug(slug, 1)
          }
        }
        addGold(Number(option.gold ?? 0))
      }
    }
  }
  for (const item of draft.manual_inventory ?? []) {
    addInventory({
      ...item,
      id: uid(),
      qty: Math.min(999, Math.max(1, Math.round(Number(item.qty) || 1))),
    })
  }
  for (const row of parseManualItems(draft.equipment_notes)) {
    addInventory({
      id: uid(),
      ref: null,
      name: row.name,
      qty: row.qty,
      weight: 0,
      equipped: false,
      category: 'gear',
      armor: null,
      notes: 'Добавлено вручную',
    })
  }

  // Background snapshot
  let background: Background | null = null
  if (backgroundEntry && backgroundData) {
    background = {
      ref: backgroundEntry.ref,
      name: backgroundEntry.name,
      origin_feat:
        draft.system === 'dnd5e-2024' ? backgroundData.origin_feat || null : null,
      ability_bonuses:
        draft.system === 'dnd5e-2024'
          ? backgroundBonusesOf(draft)
          : { ...ZERO_BONUSES },
      skill_proficiencies: bgSkills,
      tool_proficiencies: Array.from(
        new Set(
          [
            ...(backgroundData.tool_proficiencies ?? []).map(cleanToolName),
            ...draft.tool_choices.map(cleanToolName),
          ].filter(Boolean),
        ),
      ).slice(0, 50),
      equipment_option:
        draft.system === 'dnd5e-2024'
          ? cleanEquipmentOption(draft.background_equipment_option)
          : null,
      equipment_notes: draft.equipment_notes.slice(0, 2000),
      notes: '',
    }
  }

  // Spells (only level-1 caster)
  const spellsList: Spell[] = []
  const limits = spellLimits(draft.system, classData, abilities)
  if (limits && sc) {
    const seen = new Set<string>()
    for (const ref of draft.cantrips) {
      const entry = findEntryByRef(srd.spells, ref)
      const data = entry?.data as SrdSpellData | undefined
      if (!entry || !data || data.level !== 0 || seen.has(ref)) continue
      seen.add(ref)
      const spell = spellEntryToSpell(entry, classEntry.name)
      spell.prepared = false
      spellsList.push(spell)
    }
    for (const ref of draft.spells) {
      const entry = findEntryByRef(srd.spells, ref)
      const data = entry?.data as SrdSpellData | undefined
      if (!entry || !data || data.level !== 1 || seen.has(ref)) continue
      seen.add(ref)
      const spell = spellEntryToSpell(entry, classEntry.name)
      spell.prepared = true
      spellsList.push(spell)
    }
  }

  // Features
  const features: Feature[] = []
  const seenFeatureNames = new Set<string>()
  const addFeatureRow = (feature: Feature): void => {
    const key = feature.name.trim().toLowerCase()
    if (!key || seenFeatureNames.has(key) || features.length >= 50) return
    seenFeatureNames.add(key)
    features.push({ ...feature, name: feature.name.slice(0, 100) })
  }
  for (const feature of classData.features ?? []) {
    if (feature.level !== 1) continue
    addFeatureRow({
      id: uid(),
      ref: null,
      name: feature.name,
      source: classEntry.name,
      uses: null,
      notes: String(feature.description ?? '').slice(0, 2000),
    })
  }
  if (subclass && draft.subclass_ref) {
    const subclassEntry = findEntryByRef(srd.subclasses, draft.subclass_ref)
    const subclassData = subclassDataOf(subclassEntry)
    for (const feature of subclassData?.features ?? []) {
      if (feature.level > 1) continue
      addFeatureRow({
        id: uid(),
        ref: null,
        name: feature.name,
        source: `${classEntry.name} · ${subclass.name}`.slice(0, 100),
        uses: null,
        notes: String(feature.description ?? '').slice(0, 2000),
      })
    }
  }
  if (draft.system === 'dnd5e-2014' && backgroundData?.feature?.name) {
    addFeatureRow({
      id: uid(),
      ref: null,
      name: backgroundData.feature.name,
      source: backgroundEntry?.name ?? '',
      uses: null,
      notes: String(backgroundData.feature.description ?? '').slice(0, 2000),
    })
  }
  if (draft.system === 'dnd5e-2024' && backgroundData?.origin_feat) {
    const featSlug = backgroundData.feat?.slug ?? ''
    const featEntry = featSlug ? findEntryBySlug(srd.feats, featSlug) : null
    const featData = featEntry?.data as SrdFeatData | undefined
    addFeatureRow({
      id: uid(),
      ref: featEntry?.ref ?? null,
      name: backgroundData.origin_feat,
      source: 'Черта происхождения',
      uses: null,
      notes: String(featData?.description ?? backgroundEntry?.name ?? '').slice(0, 2000),
    })
  }

  // Saving throws
  const saving: DndSheet['saving_throws'] = {
    str: false,
    dex: false,
    con: false,
    int: false,
    wis: false,
    cha: false,
  }
  for (const key of classData.saving_throws ?? []) {
    if (isOneOfKeys(key)) saving[key] = true
  }

  const avatarColor = AVATAR_PALETTE.includes(draft.avatar_color)
    ? draft.avatar_color
    : deterministicAvatarColor(name || 'character') || AVATAR_PALETTE[0]!
  const base = emptyDndData(avatarColor)
  const conMod = abilityModifier(abilities.con)
  const sides = HIT_DIE_SIDES[classData.hit_die] ?? 8
  const hpMax = Math.max(1, sides + conMod)

  const data: DndSheet = {
    ...base,
    avatar_color: avatarColor,
    species,
    background,
    alignment: draft.alignment.trim().slice(0, 100),
    xp: 0,
    abilities,
    classes: [classEntryOut],
    saving_throws: saving,
    skills,
    combat: {
      current_hp: hpMax,
      temp_hp: 0,
      hit_dice_remaining: { [classData.hit_die]: 1 },
      death_saves: { successes: 0, failures: 0 },
    },
    attacks: [],
    spellcasting: {
      slots_used: {},
      pact_slots_used: 0,
      spells: spellsList,
    },
    features,
    proficiencies,
    inventory,
    overrides: {},
    notes: {
      personality: '',
      ideals: '',
      bonds: '',
      flaws: '',
      backstory: draft.notes.slice(0, 5000),
    },
  }
  return { data, name, errors }
}

export function validateWizardStep(
  step: WizardStepId,
  draft: WizardDraft,
  srd: WizardSrdBundle,
): string | null {
  const classEntry = findEntryByRef(srd.classes, draft.class_ref)
  const classData = classDataOf(classEntry)
  const speciesEntry = findEntryByRef(srd.species, draft.species_ref)
  const speciesData = speciesDataOf(speciesEntry)
  const subspeciesEntry = findEntryByRef(srd.subspecies, draft.subspecies_ref)
  const backgroundEntry = findEntryByRef(srd.backgrounds, draft.background_ref)
  const backgroundData = backgroundDataOf(backgroundEntry)
  const abilities = finalAbilities(draft, srd)

  switch (step) {
    case 'system':
      return null
    case 'class': {
      if (!classData) return 'Выберите класс'
      const hasLevelOneSubclasses = (classData.subclasses ?? []).some(
        (item) => item.subclass_level <= 1,
      )
      if (
        draft.system === 'dnd5e-2014' &&
        hasLevelOneSubclasses &&
        !draft.subclass_ref
      ) {
        return 'Выберите подкласс'
      }
      return null
    }
    case 'species': {
      if (!speciesData) return 'Выберите вид'
      const subspeciesData = subspeciesDataOf(subspeciesEntry)
      const validSubspecies =
        subspeciesData !== null && subspeciesData.species_slug === speciesData.slug
      if ((speciesData.subspecies ?? []).length > 0 && !validSubspecies) {
        return draft.system === 'dnd5e-2014' ? 'Выберите подрасу' : 'Выберите линию вида'
      }
      if ((speciesData.size_options ?? []).length > 0) {
        if (!speciesData.size_options!.includes(draft.species_size ?? '')) {
          return 'Выберите размер'
        }
      }
      const choiceInfo = speciesData.ability_bonus_choices
      if (draft.system === 'dnd5e-2014' && choiceInfo) {
        const chosenKeys = ABILITY_KEYS.filter(
          (key) => Number(draft.species_bonus_choices[key] ?? 0) > 0,
        )
        const validKeys = chosenKeys.filter((key) => choiceInfo.from.includes(key))
        if (validKeys.length !== chosenKeys.length || chosenKeys.length !== choiceInfo.choose) {
          return `Выберите ${choiceInfo.choose} характеристики для бонуса`
        }
      }
      return null
    }
    case 'background': {
      if (!backgroundData) return 'Выберите предысторию'
      if (draft.system === 'dnd5e-2024') {
        const choices = backgroundAbilityChoices(backgroundEntry)
        const values = choices.map((key) => Number(draft.background_bonuses[key] ?? 0))
        const sum = abilitySum(draft.background_bonuses)
        const mode = draft.background_bonus_mode
        const validMode =
          mode === '2+1'
            ? values.includes(2) && values.includes(1) && sum === 3
            : values.every((value) => value === 1) && values.length === 3 && sum === 3
        if (!validMode) return 'Распределите бонусы характеристик предыстории'
        for (const key of ABILITY_KEYS) {
          if (!choices.includes(key) && Number(draft.background_bonuses[key] ?? 0) > 0) {
            return 'Бонус можно назначить только на доступные характеристики'
          }
        }
      }
      return null
    }
    case 'abilities': {
      if (draft.ability_method === 'point_buy') {
        for (const key of ABILITY_KEYS) {
          const value = draft.base_abilities[key]
          if (!Number.isInteger(value) || value < 8 || value > 15) {
            return 'Точная покупка: характеристики от 8 до 15'
          }
        }
        if (pointBuyRemaining(draft.base_abilities) !== 0) {
          return `Осталось очков: ${pointBuyRemaining(draft.base_abilities)}. Потратьте все 27.`
        }
      } else if (draft.ability_method === 'standard_array') {
        if (!isStandardArray(draft.base_abilities)) {
          return 'Используйте каждый значение стандартного набора ровно один раз'
        }
      } else {
        for (const key of ABILITY_KEYS) {
          const value = draft.base_abilities[key]
          if (!Number.isInteger(value) || value < 1 || value > 30) {
            return 'Характеристики должны быть от 1 до 30'
          }
        }
      }
      for (const key of ABILITY_KEYS) {
        if (abilities[key] > 30) return 'Итоговая характеристика не может быть выше 30'
      }
      return null
    }
    case 'skills': {
      if (!classData) return 'Выберите класс'
      for (const group of classData.skill_choices ?? []) {
        if (group.kind === 'tool') {
          const chosen = draft.class_tools.filter((tool) =>
            group.from.some((option) => cleanToolName(option) === cleanToolName(tool)),
          )
          if (chosen.length !== group.choose) {
            return `Выберите инструменты/наборы: ${group.choose}`
          }
          continue
        }
        const chosen = draft.class_skills.filter((skill) => group.from.includes(skill))
        if (chosen.length !== group.choose) {
          return `Выберите навыков класса: ${group.choose}`
        }
      }
      for (const group of backgroundData?.tool_choices ?? []) {
        const chosen = draft.tool_choices.filter((tool) =>
          group.from.some((option) => cleanToolName(option) === cleanToolName(tool)),
        )
        if (chosen.length !== group.choose) {
          return `Выберите инструменты/наборы: ${group.choose}`
        }
      }
      const langCount =
        (draft.system === 'dnd5e-2014'
          ? Number(speciesData?.language_choices ?? 0) +
            Number(backgroundData?.language_choices ?? 0)
          : Number(speciesData?.language_choices ?? 0)) || 0
      const chosenLang = draft.languages_chosen.filter((value) => value.trim()).length
      if (chosenLang !== langCount) {
        return `Выберите языки: ${langCount}`
      }
      return null
    }
    case 'equipment': {
      if (!classData) return 'Выберите класс'
      for (const group of classData.starting_equipment?.groups ?? []) {
        const chosen = draft.equipment_choices[group.key]
        if (!chosen) return 'Выберите вариант стартового снаряжения'
        if (chosen !== 'manual') {
          const option = group.options.find((item) => item.key === chosen)
          if (!option) return 'Выберите вариант стартового снаряжения'
          for (let index = 0; index < (option.slots ?? []).length; index += 1) {
            const slot = option.slots[index]!
            const chosen = draft.slot_choices[`${group.key}:${index}`] ?? []
            if (chosen.length !== Math.max(1, Number(slot.choose ?? 1))) {
              return 'Выберите предмет из предложенных вариантов'
            }
          }
        }
      }
      if (draft.system === 'dnd5e-2024' && backgroundData?.equipment?.groups?.length) {
        const bg = draft.background_equipment_option
        if (!bg) return 'Выберите вариант снаряжения предыстории'
        if (bg !== 'manual') {
          const group = backgroundData.equipment.groups[0]
          const option = group?.options.find((item) => item.key === bg)
          if (!option) return 'Выберите вариант снаряжения предыстории'
          for (let index = 0; index < (option.slots ?? []).length; index += 1) {
            const slot = option.slots[index]!
            const chosen = draft.slot_choices[`bg:${group!.key}:${index}`] ?? []
            if (chosen.length !== Math.max(1, Number(slot.choose ?? 1))) {
              return 'Выберите предмет из предложенных вариантов'
            }
          }
        }
      }
      if (draft.system === 'dnd5e-2024') {
        const needed = Number(classData.weapon_mastery ?? 0)
        if (needed > 0) {
          const allowed = equipmentForClass(classData, srd.equipment).weaponMasteries
          const unique = new Set(draft.weapon_mastery)
          const invalid = draft.weapon_mastery.some((mastery) => !allowed.includes(mastery))
          if (draft.weapon_mastery.length !== needed || unique.size !== needed || invalid) {
            return `Выберите свойств мастерства оружия: ${needed}`
          }
        }
      }
      return null
    }
    case 'spells': {
      const limits = spellLimits(draft.system, classData, abilities)
      if (!limits) return null
      if (draft.cantrips.length > limits.cantrips) {
        return `Заговоров можно выбрать не больше ${limits.cantrips}`
      }
      if (draft.spells.length > limits.spells) {
        return `Заклинаний 1 круга можно выбрать не больше ${limits.spells}`
      }
      return null
    }
    case 'finish': {
      if (!draft.name.trim()) return 'Введите имя персонажа'
      if (draft.name.trim().length > 100) return 'Имя не должно превышать 100 символов'
      return null
    }
  }
}

function abilitySum(bonuses: AbilityBonuses): number {
  return ABILITY_KEYS.reduce((sum, key) => sum + Number(bonuses[key] ?? 0), 0)
}

export function equipmentDataOf(entry: SrdEntry | null): SrdEquipmentData | null {
  return entry ? (entry.data as SrdEquipmentData) : null
}

export function classSpellsFor(
  classData: SrdClassData | null,
  spells: SrdEntry[],
): { cantrips: SrdEntry[]; levelOne: SrdEntry[] } {
  if (!classData) return { cantrips: [], levelOne: [] }
  const slug = classData.slug
  const filtered = spells.filter((entry) => {
    const data = entry.data as SrdSpellData
    const classes = Array.isArray(data.classes) ? data.classes : []
    return classes.includes(slug)
  })
  return {
    cantrips: filtered.filter((entry) => Number(entry.data.level) === 0),
    levelOne: filtered.filter((entry) => Number(entry.data.level) === 1),
  }
}

export function equipmentForClass(
  classData: SrdClassData | null,
  equipment: SrdEntry[],
): { weaponMasteries: string[]; weapons: SrdEntry[] } {
  const weapons = equipment.filter(
    (entry) => (entry.data as SrdEquipmentData).category === 'weapon',
  )
  const masteries = Array.from(
    new Set(
      weapons
        .map((entry) => String((entry.data as SrdEquipmentData).mastery ?? '').trim())
        .filter(Boolean),
    ),
  ).sort((a, b) => a.localeCompare(b))
  if (!classData) return { weaponMasteries: masteries, weapons }
  return { weaponMasteries: masteries, weapons }
}

export function refSlug(ref: string | null | undefined): string {
  return slugFromRef(ref)
}
