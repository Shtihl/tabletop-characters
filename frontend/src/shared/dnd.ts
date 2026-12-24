import type { SrdEntry } from './srd'

export type AbilityKey = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'
export type SkillKey =
  | 'athletics'
  | 'acrobatics'
  | 'sleight_of_hand'
  | 'stealth'
  | 'investigation'
  | 'insight'
  | 'perception'
  | 'survival'
  | 'deception'
  | 'intimidation'
  | 'performance'
  | 'persuasion'
  | 'arcana'
  | 'history'
  | 'nature'
  | 'religion'
  | 'animal_handling'
  | 'medicine'
export type HitDieKey = 'd6' | 'd8' | 'd10' | 'd12'
export type SkillState = 'none' | 'proficient' | 'expertise'

export const ABILITY_KEYS: AbilityKey[] = ['str', 'dex', 'con', 'int', 'wis', 'cha']
export const SKILL_KEYS: SkillKey[] = [
  'athletics',
  'acrobatics',
  'sleight_of_hand',
  'stealth',
  'investigation',
  'insight',
  'perception',
  'survival',
  'deception',
  'intimidation',
  'performance',
  'persuasion',
  'arcana',
  'history',
  'nature',
  'religion',
  'animal_handling',
  'medicine',
]
export const HIT_DIE_KEYS: HitDieKey[] = ['d6', 'd8', 'd10', 'd12']
export const HIT_DIE_SIDES: Record<HitDieKey, number> = { d6: 6, d8: 8, d10: 10, d12: 12 }
export const SKILL_ABILITY: Record<SkillKey, AbilityKey> = {
  athletics: 'str',
  acrobatics: 'dex',
  sleight_of_hand: 'dex',
  stealth: 'dex',
  investigation: 'int',
  insight: 'wis',
  perception: 'wis',
  survival: 'wis',
  deception: 'cha',
  intimidation: 'cha',
  performance: 'cha',
  persuasion: 'cha',
  arcana: 'int',
  history: 'int',
  nature: 'int',
  religion: 'int',
  animal_handling: 'wis',
  medicine: 'wis',
}
export const ABILITY_LABELS: Record<AbilityKey, string> = {
  str: 'Сила',
  dex: 'Ловкость',
  con: 'Телосложение',
  int: 'Интеллект',
  wis: 'Мудрость',
  cha: 'Харизма',
}
export const ABILITY_SHORT: Record<AbilityKey, string> = {
  str: 'СИЛ',
  dex: 'ЛОВ',
  con: 'ТЕЛ',
  int: 'ИНТ',
  wis: 'МДР',
  cha: 'ХАР',
}
export const SKILL_LABELS: Record<SkillKey, string> = {
  athletics: 'Атлетика',
  acrobatics: 'Акробатика',
  sleight_of_hand: 'Ловкость рук',
  stealth: 'Скрытность',
  investigation: 'Анализ',
  insight: 'Проницательность',
  perception: 'Восприятие',
  survival: 'Выживание',
  deception: 'Обман',
  intimidation: 'Запугивание',
  performance: 'Выступление',
  persuasion: 'Убеждение',
  arcana: 'Аркана',
  history: 'История',
  nature: 'Природа',
  religion: 'Религия',
  animal_handling: 'Уход за животными',
  medicine: 'Медицина',
}
export const SKILL_STATE_LABELS: Record<SkillState, string> = {
  none: 'Нет',
  proficient: 'Владение',
  expertise: 'Мастерство',
}
export const AVATAR_PALETTE = [
  '#4C6FFF',
  '#7C5CFF',
  '#2FA37A',
  '#D9822B',
  '#C4536B',
  '#3A9BB8',
]

export interface AbilityScores {
  str: number
  dex: number
  con: number
  int: number
  wis: number
  cha: number
}

export type AbilityBonuses = AbilityScores

export interface Species {
  ref: string | null
  name: string
  lineage: string
  size: '' | 'Small' | 'Medium'
  speed: number
  ability_bonuses: AbilityBonuses
  traits: string[]
  notes: string
}

export interface Background {
  ref: string | null
  name: string
  origin_feat: string | null
  ability_bonuses: AbilityBonuses
  skill_proficiencies: string[]
  tool_proficiencies: string[]
  equipment_option: 'A' | 'B' | 'C' | 'manual' | null
  equipment_notes: string
  notes: string
}

export interface Subclass {
  ref: string | null
  name: string
}

export interface ClassEntry {
  ref: string | null
  name: string
  level: number
  hit_die: HitDieKey
  subclass: Subclass | null
  weapon_mastery: string[]
  spellcasting_ability: 'int' | 'wis' | 'cha' | null
  notes: string
}

export interface SavingThrows {
  str: boolean
  dex: boolean
  con: boolean
  int: boolean
  wis: boolean
  cha: boolean
}

export type Skills = Record<SkillKey, SkillState>

export interface DeathSaves {
  successes: number
  failures: number
}

export interface Combat {
  current_hp: number
  temp_hp: number
  hit_dice_remaining: Partial<Record<HitDieKey, number>>
  death_saves: DeathSaves
}

export interface Attack {
  id: string
  ref: string | null
  name: string
  ability: AbilityKey | null
  proficient: boolean
  magic_bonus: number
  damage_dice: string
  damage_bonus: number
  damage_type: string
  versatile_dice: string
  properties: string[]
  notes: string
}

export interface Spell {
  id: string
  ref: string | null
  name: string
  level: number
  source_class: string | null
  school: string
  prepared: boolean
  always_prepared: boolean
  concentration: boolean
  ritual: boolean
  casting_time: string
  range: string
  components: string
  duration: string
  description: string
  notes: string
}

export interface Spellcasting {
  slots_used: Record<string, number>
  pact_slots_used: number
  spells: Spell[]
}

export interface FeatureUses {
  max: number
  used: number
  recharge: 'short' | 'long' | 'day' | null
}

export interface Feature {
  id: string
  ref: string | null
  name: string
  source: string
  uses: FeatureUses | null
  notes: string
}

export interface Proficiencies {
  armor: string[]
  weapons: string[]
  tools: string[]
  languages: string[]
}

export interface ArmorSnapshot {
  base_ac: number
  max_dex: number | null
  strength_req: number | null
}

export interface InventoryItem {
  id: string
  ref: string | null
  name: string
  qty: number
  weight: number
  equipped: boolean
  category: 'weapon' | 'armor' | 'shield' | 'gear' | 'other'
  armor: ArmorSnapshot | null
  notes: string
}

export interface Notes {
  personality: string
  ideals: string
  bonds: string
  flaws: string
  backstory: string
}

export interface SpellcastingOverride {
  save_dc: number | null
  attack_bonus: number | null
}

export interface Overrides {
  proficiency_bonus?: number | null
  armor_class?: number | null
  initiative?: number | null
  speed?: number | null
  max_hp?: number | null
  passive_perception?: number | null
  spellcasting?: Record<string, SpellcastingOverride> | null
  slot_max?: Record<string, number> | null
  pact_slot_max?: number | null
}

export interface DndSheet {
  schema_version: 1
  avatar_color: string
  species: Species | null
  background: Background | null
  alignment: string
  xp: number
  abilities: AbilityScores
  classes: ClassEntry[]
  saving_throws: SavingThrows
  skills: Skills
  combat: Combat
  attacks: Attack[]
  spellcasting: Spellcasting
  features: Feature[]
  proficiencies: Proficiencies
  inventory: InventoryItem[]
  overrides: Overrides
  notes: Notes
}

export interface SpellcastingClassComputed {
  class: string
  ability: AbilityKey
  save_dc: number
  attack_bonus: number
}

export interface DndSpellcastingComputed {
  classes: SpellcastingClassComputed[]
  slots_max: Record<string, number>
  pact_slots_max: number
  pact_slot_level?: number
  caster_level?: number
}

export interface DndAttackComputed {
  id: string
  attack_bonus: number
  damage: string
  versatile_damage: string | null
}

export interface DndComputed {
  level: number
  proficiency_bonus: number
  modifiers: Record<AbilityKey, number>
  saving_throws: Record<AbilityKey, number>
  skills: Record<SkillKey, number>
  passive_perception: number
  armor_class: number
  initiative: number
  speed: number
  hp: { max: number }
  hit_dice: Record<HitDieKey, number>
  spellcasting: DndSpellcastingComputed | null
  attacks: DndAttackComputed[]
  weight_total: number
}

export interface RuleError {
  path: string
  code: string
  message: string
}

export const EMPTY_ABILITIES: AbilityScores = {
  str: 10,
  dex: 10,
  con: 10,
  int: 10,
  wis: 10,
  cha: 10,
}

export const ZERO_BONUSES: AbilityBonuses = {
  str: 0,
  dex: 0,
  con: 0,
  int: 0,
  wis: 0,
  cha: 0,
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0
    const value = char === 'x' ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

export function emptySkills(): Skills {
  const result = {} as Skills
  for (const key of SKILL_KEYS) result[key] = 'none'
  return result
}

export function emptySavingThrows(): SavingThrows {
  return { str: false, dex: false, con: false, int: false, wis: false, cha: false }
}

export function emptyDndData(avatarColor = AVATAR_PALETTE[0]!): DndSheet {
  return {
    schema_version: 1,
    avatar_color: avatarColor,
    species: null,
    background: null,
    alignment: '',
    xp: 0,
    abilities: { ...EMPTY_ABILITIES },
    classes: [],
    saving_throws: emptySavingThrows(),
    skills: emptySkills(),
    combat: {
      current_hp: 0,
      temp_hp: 0,
      hit_dice_remaining: {},
      death_saves: { successes: 0, failures: 0 },
    },
    attacks: [],
    spellcasting: { slots_used: {}, pact_slots_used: 0, spells: [] },
    features: [],
    proficiencies: { armor: [], weapons: [], tools: [], languages: [] },
    inventory: [],
    overrides: {},
    notes: { personality: '', ideals: '', bonds: '', flaws: '', backstory: '' },
  }
}

export function cloneDndData(data: DndSheet): DndSheet {
  return JSON.parse(JSON.stringify(data)) as DndSheet
}

export function normalizeDndData(raw: Record<string, unknown>): DndSheet {
  const base = emptyDndData(
    typeof raw.avatar_color === 'string' ? raw.avatar_color : AVATAR_PALETTE[0]!,
  )
  const merged = { ...base, ...raw } as DndSheet
  merged.abilities = { ...base.abilities, ...(raw.abilities as object | undefined) }
  merged.saving_throws = {
    ...base.saving_throws,
    ...(raw.saving_throws as object | undefined),
  }
  merged.skills = { ...base.skills, ...(raw.skills as object | undefined) }
  merged.combat = { ...base.combat, ...(raw.combat as object | undefined) }
  merged.spellcasting = {
    ...base.spellcasting,
    ...(raw.spellcasting as object | undefined),
  }
  merged.proficiencies = {
    ...base.proficiencies,
    ...(raw.proficiencies as object | undefined),
  }
  merged.notes = { ...base.notes, ...(raw.notes as object | undefined) }
  merged.overrides = { ...((raw.overrides as object | undefined) ?? {}) }
  merged.classes = Array.isArray(raw.classes) ? (raw.classes as ClassEntry[]) : []
  merged.attacks = Array.isArray(raw.attacks) ? (raw.attacks as Attack[]) : []
  merged.features = Array.isArray(raw.features) ? (raw.features as Feature[]) : []
  merged.inventory = Array.isArray(raw.inventory) ? (raw.inventory as InventoryItem[]) : []
  merged.spellcasting.spells = Array.isArray(merged.spellcasting.spells)
    ? merged.spellcasting.spells
    : []
  merged.spellcasting.slots_used = merged.spellcasting.slots_used ?? {}
  return merged
}

export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2)
}

export function formatSigned(value: number): string {
  return value >= 0 ? `+${value}` : String(value)
}

export function deterministicAvatarColor(seed: string): string {
  let hash = 0
  const normalized = seed.trim().toLowerCase()
  for (let index = 0; index < normalized.length; index += 1) {
    hash = (hash * 31 + normalized.charCodeAt(index)) >>> 0
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length]!
}

export function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-zа-я0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
}

export function createManualClass(): ClassEntry {
  return {
    ref: null,
    name: 'Новый класс',
    level: 1,
    hit_die: 'd8',
    subclass: null,
    weapon_mastery: [],
    spellcasting_ability: null,
    notes: '',
  }
}

export function createManualAttack(): Attack {
  return {
    id: uid(),
    ref: null,
    name: '',
    ability: 'str',
    proficient: true,
    magic_bonus: 0,
    damage_dice: '1d6',
    damage_bonus: 0,
    damage_type: '',
    versatile_dice: '',
    properties: [],
    notes: '',
  }
}

export function createManualSpell(): Spell {
  return {
    id: uid(),
    ref: null,
    name: '',
    level: 0,
    source_class: null,
    school: '',
    prepared: false,
    always_prepared: false,
    concentration: false,
    ritual: false,
    casting_time: '',
    range: '',
    components: '',
    duration: '',
    description: '',
    notes: '',
  }
}

export function createManualFeature(): Feature {
  return {
    id: uid(),
    ref: null,
    name: '',
    source: '',
    uses: null,
    notes: '',
  }
}

export function createManualInventoryItem(): InventoryItem {
  return {
    id: uid(),
    ref: null,
    name: '',
    qty: 1,
    weight: 0,
    equipped: false,
    category: 'gear',
    armor: null,
    notes: '',
  }
}

export function equipmentEntryToInventory(
  entry: SrdEntry,
  qtyOverride?: number,
): InventoryItem {
  const data = entry.data
  const category = (data.category ?? 'gear') as InventoryItem['category']
  const item: InventoryItem = {
    id: uid(),
    ref: entry.ref,
    name: entry.name,
    qty: Math.min(999, Math.max(1, qtyOverride ?? 1)),
    weight: Number(data.weight ?? 0) || 0,
    equipped: false,
    category,
    armor: null,
    notes: '',
  }
  if ((category === 'armor' || category === 'shield') && data.armor) {
    item.armor = {
      base_ac: Number(data.armor.base_ac ?? 0),
      max_dex: data.armor.max_dex == null ? null : Number(data.armor.max_dex),
      strength_req: data.armor.strength_req == null ? null : Number(data.armor.strength_req),
    }
  }
  return item
}

export function equipmentEntryToAttack(entry: SrdEntry, abilities?: AbilityScores): Attack {
  const data = entry.data
  const properties: string[] = Array.isArray(data.properties) ? data.properties : []
  const propSlugs: string[] = Array.isArray(data.property_slugs) ? data.property_slugs : []
  const isRanged = String(data.weapon_range ?? '').toLowerCase() === 'ranged'
  let ability: AbilityKey = 'str'
  if (isRanged) {
    ability = 'dex'
  } else if (propSlugs.includes('finesse') || properties.some((p) => p.toLowerCase() === 'finesse')) {
    ability = abilities && abilities.str > abilities.dex ? 'str' : 'dex'
  }
  return {
    id: uid(),
    ref: entry.ref,
    name: entry.name,
    ability,
    proficient: true,
    magic_bonus: 0,
    damage_dice: String(data.damage_dice ?? ''),
    damage_bonus: 0,
    damage_type: String(data.damage_type ?? '').toLowerCase(),
    versatile_dice: String(data.versatile_dice ?? ''),
    properties,
    notes: data.mastery ? `Mastery: ${String(data.mastery)}` : '',
  }
}

export function spellEntryToSpell(entry: SrdEntry, sourceClass: string | null): Spell {
  const data = entry.data
  return {
    id: uid(),
    ref: entry.ref,
    name: entry.name,
    level: Number(data.level ?? 0),
    source_class: sourceClass,
    school: String(data.school ?? ''),
    prepared: Number(data.level ?? 0) > 0,
    always_prepared: false,
    concentration: Boolean(data.concentration),
    ritual: Boolean(data.ritual),
    casting_time: String(data.casting_time ?? ''),
    range: String(data.range ?? ''),
    components: [data.components, data.material].filter(Boolean).join(', ').slice(0, 100),
    duration: String(data.duration ?? ''),
    description: String(data.description ?? '').slice(0, 4000),
    notes: '',
  }
}

export function featureEntryToFeature(entry: SrdEntry): Feature {
  const data = entry.data
  const source = [data.class_name, data.subclass_name].filter(Boolean).join(' · ')
  return {
    id: uid(),
    ref: entry.ref,
    name: entry.name,
    source: source.slice(0, 100),
    uses: null,
    notes: String(data.description ?? '').slice(0, 2000),
  }
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}
