import { api } from './api'
import type { AbilityKey, HitDieKey } from './dnd'
import type { RulesetCode } from './types'

export type SrdKind =
  | 'class'
  | 'subclass'
  | 'species'
  | 'subspecies'
  | 'background'
  | 'feat'
  | 'feature'
  | 'spell'
  | 'equipment'

export const SRD_KINDS: SrdKind[] = [
  'class',
  'subclass',
  'species',
  'subspecies',
  'background',
  'feat',
  'feature',
  'spell',
  'equipment',
]

export const SRD_KIND_LABELS: Record<SrdKind, string> = {
  class: 'Классы',
  subclass: 'Подклассы',
  species: 'Виды',
  subspecies: 'Линии видов',
  background: 'Предыстории',
  feat: 'Черты',
  feature: 'Особенности',
  spell: 'Заклинания',
  equipment: 'Снаряжение',
}

export interface SrdEntry {
  ref: string
  ruleset_code: string
  content_version: string
  kind: SrdKind
  slug: string
  name: string
  summary: string
  source: string
  license: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any>
}

export interface SrdEntryListResponse {
  items: SrdEntry[]
  total: number
  offset: number
  limit: number
}

export interface SrdSkillChoice {
  choose: number
  from: string[]
  desc?: string
  kind?: string
}

export interface SrdEquipmentRef {
  slug: string
  name: string
  qty: number
}

export interface SrdSlotChoice {
  label: string
  choose: number
  options: { slug: string; name: string }[]
}

export interface SrdOption {
  key: string
  label: string
  items: SrdEquipmentRef[]
  slots: SrdSlotChoice[]
  gold: number
}

export interface SrdOptionGroup {
  key: string
  desc: string
  choose: number
  options: SrdOption[]
}

export interface SrdStartingEquipment {
  fixed: SrdEquipmentRef[]
  groups: SrdOptionGroup[]
  gold?: number
}

export interface SrdSpellcasting {
  ability: AbilityKey
  level: number
  type: 'full' | 'half' | 'third' | 'pact' | 'none'
  level_one?: {
    cantrips: number
    spells: number | null
    mode: string
    formula?: string
  }
  info: { name: string; description: string }[]
}

export interface SrdClassData {
  slug: string
  name: string
  hit_die: HitDieKey
  primary_ability: AbilityKey[]
  saving_throws: AbilityKey[]
  proficiencies: { armor: string[]; weapons: string[]; tools: string[] }
  skill_choices: SrdSkillChoice[]
  spellcasting: SrdSpellcasting | null
  subclass_level: number
  subclasses: { slug: string; name: string; subclass_level: number }[]
  starting_equipment: SrdStartingEquipment
  features: { level: number; name: string; description: string }[]
  weapon_mastery: number
}

export interface SrdSubclassData {
  slug: string
  name: string
  class_slug: string
  class_name: string
  flavor: string
  description: string
  subclass_level: number
  features: { level: number; name: string; description: string }[]
}

export interface SrdSpeciesData {
  slug: string
  name: string
  size: string
  size_options?: string[]
  speed: number
  ability_bonuses?: Partial<Record<AbilityKey, number>>
  ability_bonus_choices?: {
    choose: number
    amount: number
    from: AbilityKey[]
  } | null
  languages?: string[]
  language_choices?: number
  traits: { name: string; description: string; level?: number }[]
  subspecies: { slug: string; name: string }[]
  description?: string
}

export interface SrdSubspeciesData {
  slug: string
  name: string
  species_slug: string
  species_name: string
  ability_bonuses?: Partial<Record<AbilityKey, number>>
  traits: { name: string; description: string; level?: number }[]
  description?: string
  damage_type?: string
}

export interface SrdBackgroundData {
  slug: string
  name: string
  ability_scores: AbilityKey[]
  feat: { slug: string | null; name: string; base_name?: string; note?: string | null } | null
  origin_feat: string
  skill_proficiencies: string[]
  tool_proficiencies: string[]
  tool_choices: SrdSkillChoice[]
  languages: string[]
  language_choices: number
  equipment: SrdStartingEquipment
  feature: { name: string; description: string } | null
  description: string
}

export interface SrdSpellData {
  slug: string
  name: string
  level: number
  school: string
  casting_time: string
  range: string
  components: string
  material: string
  duration: string
  concentration: boolean
  ritual: boolean
  attack_type: string | null
  damage_dice: string
  damage_type: string
  save: string | null
  description: string
  higher_level: string
  classes: string[]
}

export interface SrdEquipmentData {
  slug: string
  name: string
  category: 'weapon' | 'armor' | 'shield' | 'gear' | 'other'
  equipment_group: string
  weight: number
  cost: { quantity: number; unit: string } | null
  description: string
  weapon_category?: string
  weapon_range?: string
  damage_dice?: string
  damage_type?: string
  versatile_dice?: string
  properties?: string[]
  property_slugs?: string[]
  range?: { normal?: number; long?: number } | null
  mastery?: string | null
  mastery_slug?: string | null
  armor?: {
    base_ac: number
    max_dex: number | null
    strength_req: number | null
  } | null
  armor_category?: string
  stealth_disadvantage?: boolean
  contents?: { slug: string; name: string; qty: number }[]
}

export interface SrdFeatureData {
  slug: string
  name: string
  description: string
  level: number
  class_slug: string
  class_name: string
  subclass_slug: string
  subclass_name: string
}

export interface SrdFeatData {
  slug: string
  name: string
  type: string
  prerequisites: string
  description: string
  repeatable: string
}

export interface SrdFact {
  label: string
  value: string
}

const ABILITY_NAMES_RU: Record<string, string> = {
  str: 'Сила',
  dex: 'Ловкость',
  con: 'Телосложение',
  int: 'Интеллект',
  wis: 'Мудрость',
  cha: 'Харизма',
}

const SKILL_NAMES_RU: Record<string, string> = {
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

export function ruAbility(key: string): string {
  return ABILITY_NAMES_RU[key] ?? key
}

export function ruSkill(key: string): string {
  return SKILL_NAMES_RU[key] ?? key
}

export function entryFacts(entry: SrdEntry): SrdFact[] {
  const d = entry.data
  const facts: SrdFact[] = []
  switch (entry.kind) {
    case 'class': {
      if (d.hit_die) facts.push({ label: 'Кость хитов', value: String(d.hit_die) })
      if (Array.isArray(d.saving_throws)) {
        facts.push({
          label: 'Спасброски',
          value: d.saving_throws.map((key: string) => ruAbility(key)).join(', '),
        })
      }
      if (d.weapon_mastery) {
        facts.push({ label: 'Мастерство оружия', value: String(d.weapon_mastery) })
      }
      if (d.spellcasting) {
        const sc = d.spellcasting as { ability?: string; type?: string }
        const typeRu: Record<string, string> = {
          full: 'полный заклинатель',
          half: 'полузаклинатель',
          third: 'третий заклинатель',
          pact: 'магия договора',
        }
        facts.push({
          label: 'Заклинания',
          value: `${ruAbility(String(sc.ability ?? ''))} · ${typeRu[String(sc.type)] ?? String(sc.type ?? '')}`,
        })
      }
      break
    }
    case 'subclass': {
      if (d.class_name) facts.push({ label: 'Класс', value: String(d.class_name) })
      if (d.subclass_level) facts.push({ label: 'Уровень', value: `${d.subclass_level}` })
      break
    }
    case 'species': {
      if (d.size) facts.push({ label: 'Размер', value: String(d.size) })
      if (d.speed) facts.push({ label: 'Скорость', value: `${d.speed} фт.` })
      if (d.subspecies?.length) {
        facts.push({
          label: 'Линии',
          value: (d.subspecies as { name: string }[]).map((row) => row.name).join(', '),
        })
      }
      break
    }
    case 'subspecies': {
      if (d.species_name) facts.push({ label: 'Вид', value: String(d.species_name) })
      break
    }
    case 'background': {
      if (Array.isArray(d.ability_scores) && d.ability_scores.length) {
        facts.push({
          label: 'Характеристики',
          value: d.ability_scores.map((key: string) => ruAbility(key)).join(', '),
        })
      }
      if (d.origin_feat) facts.push({ label: 'Черта происхождения', value: String(d.origin_feat) })
      if (Array.isArray(d.skill_proficiencies) && d.skill_proficiencies.length) {
        facts.push({
          label: 'Навыки',
          value: d.skill_proficiencies.map((key: string) => ruSkill(key)).join(', '),
        })
      }
      break
    }
    case 'feat': {
      if (d.type) facts.push({ label: 'Тип', value: String(d.type) })
      break
    }
    case 'feature': {
      const source = [d.class_name, d.subclass_name].filter(Boolean).join(' · ')
      if (source) facts.push({ label: 'Источник', value: source })
      if (d.level) facts.push({ label: 'Уровень', value: String(d.level) })
      break
    }
    case 'spell': {
      const level = Number(d.level ?? 0)
      facts.push({ label: 'Круг', value: level === 0 ? 'Заговор' : `${level}` })
      if (d.school) facts.push({ label: 'Школа', value: String(d.school) })
      if (d.casting_time) facts.push({ label: 'Время', value: String(d.casting_time) })
      if (d.range) facts.push({ label: 'Дистанция', value: String(d.range) })
      if (d.damage_dice) {
        facts.push({
          label: 'Урон',
          value: `${d.damage_dice}${d.damage_type ? ` (${d.damage_type})` : ''}`,
        })
      }
      if (d.concentration) facts.push({ label: 'Концентрация', value: 'да' })
      if (d.ritual) facts.push({ label: 'Ритуал', value: 'да' })
      break
    }
    case 'equipment': {
      if (d.category === 'weapon') {
        facts.push({
          label: 'Оружие',
          value: [
            d.weapon_category,
            d.weapon_range,
            d.damage_dice,
            d.damage_type,
            d.versatile_dice ? `универсальное ${d.versatile_dice}` : '',
          ]
            .filter(Boolean)
            .join(' · '),
        })
        if (d.properties?.length) {
          facts.push({ label: 'Свойства', value: (d.properties as string[]).join(', ') })
        }
        if (d.mastery) facts.push({ label: 'Мастерство', value: String(d.mastery) })
      } else if (d.category === 'armor' || d.category === 'shield') {
        if (d.armor?.base_ac) facts.push({ label: 'Класс брони', value: `${d.armor.base_ac}` })
        if (d.armor?.max_dex != null) {
          facts.push({ label: 'Макс. ЛОВ', value: `${d.armor.max_dex}` })
        }
        if (d.armor?.strength_req) {
          facts.push({ label: 'Требование силы', value: `${d.armor.strength_req}` })
        }
      }
      if (d.weight != null) facts.push({ label: 'Вес', value: `${d.weight} фнт.` })
      if (d.cost?.quantity) {
        facts.push({
          label: 'Цена',
          value: `${d.cost.quantity} ${d.cost.unit === 'gp' ? 'зм' : d.cost.unit === 'sp' ? 'см' : d.cost.unit === 'cp' ? 'мм' : d.cost.unit}`,
        })
      }
      break
    }
  }
  return facts
}

export function entryDescription(entry: SrdEntry): string {
  const d = entry.data
  if (typeof d.description === 'string' && d.description.trim()) return d.description
  if (typeof d.flavor === 'string' && d.flavor.trim()) return d.flavor
  if (typeof d.feature?.description === 'string') return d.feature.description
  if (typeof d.higher_level === 'string' && d.higher_level.trim()) return d.higher_level
  if (typeof d.note === 'string' && d.note.trim()) return d.note
  return entry.summary ?? ''
}

const allCache = new Map<string, Promise<SrdEntry[]>>()

export function clearSrdCache(): void {
  allCache.clear()
}

export async function fetchAllSrdEntries(
  rulesetCode: RulesetCode,
  kind: SrdKind,
): Promise<SrdEntry[]> {
  const key = `${rulesetCode}:${kind}`
  const cached = allCache.get(key)
  if (cached) return cached
  const promise = (async () => {
    const items: SrdEntry[] = []
    let offset = 0
    const limit = 200
    for (;;) {
      const page = await api.get<SrdEntryListResponse>(
        `/srd/${rulesetCode}/entries?kind=${encodeURIComponent(kind)}&offset=${offset}&limit=${limit}`,
      )
      items.push(...page.items)
      offset += page.items.length
      if (items.length >= page.total || page.items.length === 0) break
    }
    return items
  })()
  allCache.set(key, promise)
  try {
    return await promise
  } catch (error) {
    allCache.delete(key)
    throw error
  }
}

export async function fetchSrdEntry(
  rulesetCode: RulesetCode,
  kind: SrdKind,
  slug: string,
): Promise<SrdEntry> {
  return api.get<SrdEntry>(
    `/srd/${rulesetCode}/entries/${encodeURIComponent(kind)}/${encodeURIComponent(slug)}`,
  )
}

export async function searchSrdEntries(
  rulesetCode: RulesetCode,
  options: { kind?: SrdKind | null; q?: string; limit?: number; offset?: number } = {},
): Promise<SrdEntryListResponse> {
  const params = new URLSearchParams()
  if (options.kind) params.set('kind', options.kind)
  const query = (options.q ?? '').trim()
  if (query) params.set('q', query)
  params.set('limit', String(options.limit ?? 60))
  params.set('offset', String(options.offset ?? 0))
  return api.get<SrdEntryListResponse>(`/srd/${rulesetCode}/entries?${params.toString()}`)
}
