/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  ABILITY_KEYS,
  AVATAR_PALETTE,
  equipmentEntryToInventory,
  uid,
  type AbilityKey,
  type AbilityScores,
  type InventoryItem,
} from '@/shared/dnd'
import type { SrdEntry } from '@/shared/srd'
import {
  DEFAULT_LANGUAGES,
  POINT_BUY_BUDGET,
  STANDARD_ARRAY,
  backgroundAbilityChoices,
  backgroundBonusesOf,
  backgroundDataOf,
  buildWizardCharacter,
  classDataOf,
  classSpellsFor,
  clearWizardDraft,
  createEmptyDraft,
  defaultBackgroundBonuses,
  defaultBaseAbilities,
  draftHasChanges,
  emptySrdBundle,
  equipmentForClass,
  finalAbilities,
  findEntryBySlug,
  isStandardArray,
  levelOneCasterData,
  loadWizardDraft,
  parseManualItems,
  pointBuyRemaining,
  pointBuyUsed,
  saveWizardDraft,
  speciesBonuses,
  spellLimits,
  validateWizardStep,
  wizardDraftKey,
  wizardSteps,
  type DndRulesetCode,
  type WizardDraft,
  type WizardSrdBundle,
} from '@/shared/wizard'

function srdDir(): string {
  const candidates = [
    resolve(process.cwd(), '..', 'backend', 'app', 'data', 'srd'),
    resolve(process.cwd(), 'backend', 'app', 'data', 'srd'),
  ]
  const found = candidates.find((path) => existsSync(path))
  if (!found) throw new Error('SRD packs directory not found')
  return found
}

function loadBundle(rulesetCode: DndRulesetCode): WizardSrdBundle {
  const version = rulesetCode === 'dnd5e-2024' ? '5.2' : '5.1'
  const raw = JSON.parse(
    readFileSync(resolve(srdDir(), `srd-${version}.json`), 'utf8'),
  ) as { content_version: string; entries: Omit<SrdEntry, 'ref'>[] }
  const all: SrdEntry[] = raw.entries.map((entry) => ({
    ...entry,
    ref: `${raw.content_version}:${entry.kind}:${entry.slug}`,
  }))
  const bundle = emptySrdBundle()
  for (const entry of all) {
    if (entry.kind === 'class') bundle.classes.push(entry)
    else if (entry.kind === 'subclass') bundle.subclasses.push(entry)
    else if (entry.kind === 'species') bundle.species.push(entry)
    else if (entry.kind === 'subspecies') bundle.subspecies.push(entry)
    else if (entry.kind === 'background') bundle.backgrounds.push(entry)
    else if (entry.kind === 'feat') bundle.feats.push(entry)
    else if (entry.kind === 'spell') bundle.spells.push(entry)
    else if (entry.kind === 'equipment') bundle.equipment.push(entry)
  }
  return bundle
}

function entryOf(bundle: WizardSrdBundle, kind: keyof WizardSrdBundle, slug: string): SrdEntry {
  const entry = findEntryBySlug(bundle[kind], slug)
  if (!entry) throw new Error(`Missing ${kind} ${slug}`)
  return entry
}

function manualItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: uid(),
    ref: null,
    name: 'Предмет',
    qty: 1,
    weight: 0,
    equipped: false,
    category: 'gear',
    armor: null,
    notes: '',
    ...overrides,
  }
}

function assertCommonSheet(data: ReturnType<typeof buildWizardCharacter>['data']): void {
  const ids = [
    ...data.spellcasting.spells.map((spell) => spell.id),
    ...data.features.map((feature) => feature.id),
    ...data.inventory.map((item) => item.id),
  ]
  expect(new Set(ids).size).toBe(ids.length)
  expect(data.schema_version).toBe(1)
  expect(AVATAR_PALETTE).toContain(data.avatar_color)
  for (const key of ABILITY_KEYS) {
    expect(data.abilities[key]).toBeGreaterThanOrEqual(1)
    expect(data.abilities[key]).toBeLessThanOrEqual(30)
  }
  for (const item of data.inventory) {
    expect(item.name.length).toBeGreaterThan(0)
    expect(item.name.length).toBeLessThanOrEqual(200)
    expect(item.qty).toBeGreaterThanOrEqual(1)
    expect(item.qty).toBeLessThanOrEqual(999)
  }
}

describe('wizard draft storage', () => {
  it('creates an empty draft with defaults', () => {
    const draft = createEmptyDraft('u1', 'dnd5e-2024')
    expect(draft.version).toBe(1)
    expect(draft.user_id).toBe('u1')
    expect(draft.system).toBe('dnd5e-2024')
    expect(draft.step).toBe('system')
    expect(draft.ability_method).toBe('point_buy')
    expect(draft.base_abilities).toEqual({
      str: 8,
      dex: 8,
      con: 8,
      int: 8,
      wis: 8,
      cha: 8,
    })
    expect(draft.background_bonus_mode).toBe('2+1')
    expect(draft.background_bonuses).toEqual({
      str: 0,
      dex: 0,
      con: 0,
      int: 0,
      wis: 0,
      cha: 0,
    })
    expect(draft.manual_inventory).toEqual([])
    expect(draftHasChanges(draft)).toBe(false)

    draft.name = 'Арамиль'
    expect(draftHasChanges(draft)).toBe(true)
    draft.name = ''
    expect(draftHasChanges(draft)).toBe(false)
    draft.step = 'class'
    expect(draftHasChanges(draft)).toBe(true)
  })

  it('saves and loads drafts with a fresh updated_at timestamp', () => {
    const draft = createEmptyDraft('u1', 'dnd5e-2024')
    draft.name = 'Арамиль'
    draft.step = 'species'
    draft.slot_choices = { 'class-1:0': ['longsword'] }
    saveWizardDraft(draft)

    const key = wizardDraftKey('u1', 'dnd5e-2024')
    expect(key).toBe('tc:wizard:u1:dnd5e-2024')
    const raw = JSON.parse(localStorage.getItem(key)!) as WizardDraft
    expect(raw.name).toBe('Арамиль')
    expect(raw.updated_at).toBeTruthy()
    expect(Date.parse(raw.updated_at)).not.toBeNaN()

    const loaded = loadWizardDraft('u1', 'dnd5e-2024')
    expect(loaded).not.toBeNull()
    expect(loaded?.name).toBe('Арамиль')
    expect(loaded?.step).toBe('species')
    expect(loaded?.slot_choices).toEqual({ 'class-1:0': ['longsword'] })
    expect(loadWizardDraft('u1', 'dnd5e-2014')).toBeNull()
    expect(loadWizardDraft('u2', 'dnd5e-2024')).toBeNull()
  })

  it('normalizes legacy and malformed stored data', () => {
    const draft = createEmptyDraft('u1', 'dnd5e-2024')
    const key = wizardDraftKey('u1', 'dnd5e-2024')
    localStorage.setItem(
      key,
      JSON.stringify({
        ...draft,
        step: 'skills',
        avatar_color: '#000000',
        slot_choices: { legacy: 'longsword', empty: '', multi: ['a', 'b', 5, ''] },
        manual_inventory: [
          {
            name: '  Факел ',
            qty: 0,
            weight: -5,
            category: 'magic',
            armor: { base_ac: 12.6, max_dex: null, strength_req: 'x' },
            notes: 'n'.repeat(3000),
          },
          { name: '', qty: 2 },
          null,
        ],
        unknown_field: 'ignored',
      }),
    )
    const loaded = loadWizardDraft('u1', 'dnd5e-2024')
    expect(loaded?.slot_choices).toEqual({
      legacy: ['longsword'],
      empty: [],
      multi: ['a', 'b'],
    })
    expect(loaded?.avatar_color).toBe(AVATAR_PALETTE[0])
    expect(loaded?.manual_inventory).toHaveLength(1)
    const item = loaded!.manual_inventory[0]!
    expect(item.name).toBe('Факел')
    expect(item.qty).toBe(1)
    expect(item.weight).toBe(0)
    expect(item.category).toBe('gear')
    expect(item.armor).toEqual({ base_ac: 13, max_dex: null, strength_req: 0 })
    expect(item.notes).toHaveLength(2000)
  })

  it('ignores invalid JSON, wrong versions and mismatched owners', () => {
    const key = wizardDraftKey('u1', 'dnd5e-2024')
    localStorage.setItem(key, '{not json')
    expect(loadWizardDraft('u1', 'dnd5e-2024')).toBeNull()

    localStorage.setItem(key, JSON.stringify({ ...createEmptyDraft('u1'), version: 2 }))
    expect(loadWizardDraft('u1', 'dnd5e-2024')).toBeNull()

    localStorage.setItem(key, JSON.stringify(createEmptyDraft('u2', 'dnd5e-2024')))
    expect(loadWizardDraft('u1', 'dnd5e-2024')).toBeNull()

    saveWizardDraft(createEmptyDraft('u1', 'dnd5e-2024'))
    clearWizardDraft('u1', 'dnd5e-2024')
    expect(loadWizardDraft('u1', 'dnd5e-2024')).toBeNull()
  })
})

describe('wizard ability helpers', () => {
  it('supports point buy budget and costs', () => {
    expect(defaultBaseAbilities('point_buy')).toEqual({
      str: 8,
      dex: 8,
      con: 8,
      int: 8,
      wis: 8,
      cha: 8,
    })
    expect(pointBuyUsed(defaultBaseAbilities('point_buy'))).toBe(0)
    expect(pointBuyRemaining(defaultBaseAbilities('point_buy'))).toBe(POINT_BUY_BUDGET)
    expect(POINT_BUY_BUDGET).toBe(27)

    const maxed: AbilityScores = { str: 15, dex: 15, con: 14, int: 10, wis: 8, cha: 8 }
    expect(pointBuyUsed(maxed)).toBe(27)
    expect(pointBuyRemaining(maxed)).toBe(0)

    const over: AbilityScores = { ...maxed, cha: 9 }
    expect(pointBuyRemaining(over)).toBe(-1)
  })

  it('supports the standard array in any permutation', () => {
    const base = defaultBaseAbilities('standard_array')
    expect(Object.values(base).sort((a, b) => a - b)).toEqual(
      [...STANDARD_ARRAY].sort((a, b) => a - b),
    )
    expect(isStandardArray(base)).toBe(true)
    expect(isStandardArray({ str: 8, dex: 15, con: 14, int: 13, wis: 12, cha: 10 })).toBe(true)
    expect(isStandardArray({ ...base, str: 16 })).toBe(false)
    expect(defaultBaseAbilities('manual')).toEqual({
      str: 10,
      dex: 10,
      con: 10,
      int: 10,
      wis: 10,
      cha: 10,
    })
  })

  it('builds the step list depending on level-1 spellcasting', () => {
    expect(wizardSteps(false)).toEqual([
      'system',
      'class',
      'species',
      'background',
      'abilities',
      'skills',
      'equipment',
      'finish',
    ])
    const casterSteps = wizardSteps(true)
    expect(casterSteps).toContain('spells')
    expect(casterSteps.indexOf('spells')).toBe(casterSteps.indexOf('finish') - 1)
  })

  it('calculates spell limits for editions and classes', async () => {
    const srd2024 = loadBundle('dnd5e-2024')
    const srd2014 = loadBundle('dnd5e-2014')
    const scores: AbilityScores = { str: 10, dex: 10, con: 10, int: 16, wis: 16, cha: 10 }

    const wizard24 = classDataOf(entryOf(srd2024, 'classes', 'wizard'))
    const wizard14 = classDataOf(entryOf(srd2014, 'classes', 'wizard'))
    const cleric14 = classDataOf(entryOf(srd2014, 'classes', 'cleric'))
    const paladin14 = classDataOf(entryOf(srd2014, 'classes', 'paladin'))
    const paladin24 = classDataOf(entryOf(srd2024, 'classes', 'paladin'))
    const fighter24 = classDataOf(entryOf(srd2024, 'classes', 'fighter'))

    expect(levelOneCasterData(wizard24)?.ability).toBe('int')
    expect(levelOneCasterData(paladin14)).toBeNull()
    expect(levelOneCasterData(paladin24)?.ability).toBe('cha')
    expect(levelOneCasterData(fighter24)).toBeNull()

    expect(spellLimits('dnd5e-2024', wizard24, scores)).toEqual({
      cantrips: 3,
      spells: 4,
      mode: 'spellbook',
    })
    expect(spellLimits('dnd5e-2014', wizard14, scores)).toEqual({
      cantrips: 3,
      spells: 6,
      mode: 'spellbook',
    })
    expect(spellLimits('dnd5e-2014', cleric14, scores)).toEqual({
      cantrips: 3,
      spells: 4,
      mode: 'prepared',
    })
    expect(spellLimits('dnd5e-2014', cleric14, { ...scores, wis: 10 })?.spells).toBe(1)
    expect(spellLimits('dnd5e-2024', paladin24, scores)).toEqual({
      cantrips: 0,
      spells: 2,
      mode: 'prepared',
    })
    expect(spellLimits('dnd5e-2014', paladin14, scores)).toBeNull()
    expect(spellLimits('dnd5e-2024', fighter24, scores)).toBeNull()
  })
})

describe('2024 wizard flow', () => {
  const srd = loadBundle('dnd5e-2024')

  function makeWizardDraft(): WizardDraft {
    const draft = createEmptyDraft('u1', 'dnd5e-2024')
    draft.class_ref = entryOf(srd, 'classes', 'wizard').ref
    draft.species_ref = entryOf(srd, 'species', 'elf').ref
    draft.subspecies_ref = entryOf(srd, 'subspecies', 'elven-lineage-high-elf').ref
    const sage = entryOf(srd, 'backgrounds', 'sage')
    draft.background_ref = sage.ref
    const choices = backgroundAbilityChoices(sage)
    draft.background_bonuses = defaultBackgroundBonuses('2+1', choices)
    draft.base_abilities = { str: 8, dex: 15, con: 14, int: 15, wis: 10, cha: 8 }
    draft.class_skills = ['insight', 'investigation']
    const wizardData = classDataOf(entryOf(srd, 'classes', 'wizard'))!
    const classGroup = wizardData.starting_equipment.groups[0]!
    draft.equipment_choices = { [classGroup.key]: classGroup.options[0]!.key }
    const sageData = backgroundDataOf(sage)!
    const bgGroup = sageData.equipment.groups[0]!
    draft.background_equipment_option = bgGroup.options[0]!.key
    draft.manual_inventory.push(
      manualItem({ name: 'Факел', qty: 2 }),
      manualItem({
        ...equipmentEntryToInventory(entryOf(srd, 'equipment', 'longsword')),
        qty: 1,
      }),
    )
    draft.equipment_notes = 'Кинжал ×2\nВерёвка (50 фт.)'
    const available = classSpellsFor(wizardData, srd.spells)
    draft.cantrips = available.cantrips.slice(0, 3).map((entry) => entry.ref)
    draft.spells = available.levelOne.slice(0, 4).map((entry) => entry.ref)
    draft.name = 'Арамиль'
    draft.avatar_color = AVATAR_PALETTE[2]!
    draft.alignment = 'Нейтрально-добрый'
    draft.notes = 'Биография персонажа'
    return draft
  }

  it('validates every step and builds a complete wizard character', () => {
    const draft = makeWizardDraft()
    for (const step of wizardSteps(true)) {
      expect(validateWizardStep(step, draft, srd), step).toBeNull()
    }

    const built = buildWizardCharacter(draft, srd)
    expect(built.errors).toEqual([])
    expect(built.name).toBe('Арамиль')
    const data = built.data
    assertCommonSheet(data)

    expect(data.avatar_color).toBe(AVATAR_PALETTE[2])
    expect(data.alignment).toBe('Нейтрально-добрый')
    expect(data.notes.backstory).toBe('Биография персонажа')

    expect(data.classes).toHaveLength(1)
    const cls = data.classes[0]!
    expect(cls.ref).toBe(entryOf(srd, 'classes', 'wizard').ref)
    expect(cls.name).toBe('Wizard')
    expect(cls.level).toBe(1)
    expect(cls.hit_die).toBe('d6')
    expect(cls.subclass).toBeNull()
    expect(cls.weapon_mastery).toEqual([])
    expect(cls.spellcasting_ability).toBe('int')

    const species = data.species!
    expect(species.ref).toBe(entryOf(srd, 'species', 'elf').ref)
    expect(species.lineage).toBe(entryOf(srd, 'subspecies', 'elven-lineage-high-elf').name)
    expect(species.size).toBe('Medium')
    expect(species.speed).toBe(30)
    expect(species.ability_bonuses).toEqual({
      str: 0,
      dex: 0,
      con: 0,
      int: 0,
      wis: 0,
      cha: 0,
    })
    expect(species.traits.length).toBeGreaterThan(0)

    const sageData = backgroundDataOf(entryOf(srd, 'backgrounds', 'sage'))!
    const background = data.background!
    expect(background.ref).toBe(entryOf(srd, 'backgrounds', 'sage').ref)
    expect(background.origin_feat).toBe(sageData.origin_feat)
    expect(background.ability_bonuses).toEqual(draft.background_bonuses)
    expect(background.skill_proficiencies).toEqual(['arcana', 'history'])
    expect(background.tool_proficiencies).toEqual(["Calligrapher's Supplies"])
    expect(background.equipment_option).toBe('A')
    expect(background.equipment_notes).toBe(draft.equipment_notes)

    expect(data.abilities).toEqual(finalAbilities(draft, srd))
    expect(data.abilities).toEqual({
      str: 8,
      dex: 15,
      con: 16,
      int: 16,
      wis: 10,
      cha: 8,
    })

    expect(data.saving_throws).toEqual({
      str: false,
      dex: false,
      con: false,
      int: true,
      wis: true,
      cha: false,
    })
    expect(data.skills.arcana).toBe('proficient')
    expect(data.skills.history).toBe('proficient')
    expect(data.skills.insight).toBe('proficient')
    expect(data.skills.investigation).toBe('proficient')
    expect(data.skills.athletics).toBe('none')

    expect(data.proficiencies.armor).toEqual([])
    expect(data.proficiencies.weapons).toEqual(['Simple Weapons'])
    expect(data.proficiencies.tools).toEqual(["Calligrapher's Supplies"])
    expect(data.proficiencies.languages).toEqual([])

    expect(data.combat.current_hp).toBe(9)
    expect(data.combat.temp_hp).toBe(0)
    expect(data.combat.hit_dice_remaining).toEqual({ d6: 1 })

    expect(data.spellcasting.spells).toHaveLength(7)
    expect(data.spellcasting.spells.slice(0, 3).every((spell) => !spell.prepared)).toBe(true)
    expect(data.spellcasting.spells.slice(0, 3).every((spell) => spell.level === 0)).toBe(true)
    expect(data.spellcasting.spells.slice(3).every((spell) => spell.prepared)).toBe(true)
    expect(data.spellcasting.spells.slice(3).every((spell) => spell.level === 1)).toBe(true)
    expect(data.spellcasting.spells.every((spell) => spell.source_class === 'Wizard')).toBe(true)
    expect(data.spellcasting.spells.every((spell) => spell.ref?.startsWith('srd-5.2:spell:'))).toBe(
      true,
    )

    expect(data.features.some((feature) => feature.name === sageData.origin_feat)).toBe(true)
    const origin = data.features.find((feature) => feature.name === sageData.origin_feat)!
    expect(origin.ref).toBe(entryOf(srd, 'feats', 'magic-initiate').ref)
    expect(origin.source).toBe('Черта происхождения')

    const inventory = data.inventory
    const torch = inventory.find((item) => item.name === 'Факел')
    expect(torch?.qty).toBe(2)
    expect(torch?.ref).toBeNull()
    expect(inventory.find((item) => item.name === 'Кинжал')?.qty).toBe(2)
    expect(inventory.find((item) => item.name === 'Верёвка (50 фт.)')?.qty).toBe(1)
    const sword = inventory.find((item) => item.name === 'Longsword')
    expect(sword?.ref).toBe('srd-5.2:equipment:longsword')
    expect(sword?.category).toBe('weapon')
    expect(inventory.find((item) => item.name === 'Золото (зм)')?.qty).toBe(13)

    const classGroup = classDataOf(entryOf(srd, 'classes', 'wizard'))!.starting_equipment.groups[0]!
    const classOption = classGroup.options[0]!
    for (const item of classOption.items) {
      expect(
        inventory.some((row) => row.ref === `srd-5.2:equipment:${item.slug}`),
        item.slug,
      ).toBe(true)
    }
    const sageGroup = sageData.equipment.groups[0]!
    for (const item of sageGroup.options[0]!.items) {
      expect(
        inventory.some((row) => row.ref === `srd-5.2:equipment:${item.slug}`),
        item.slug,
      ).toBe(true)
    }
  })

  it('requires lineage and a valid size choice for species', () => {
    const draft = makeWizardDraft()
    draft.subspecies_ref = null
    expect(validateWizardStep('species', draft, srd)).toBe('Выберите линию вида')

    draft.species_ref = entryOf(srd, 'species', 'dwarf').ref
    draft.subspecies_ref = entryOf(srd, 'subspecies', 'elven-lineage-high-elf').ref
    expect(validateWizardStep('species', draft, srd)).toBeNull()
    expect(buildWizardCharacter({ ...draft, name: 'Дворф' }, srd).data.species?.lineage ?? '').toBe('')

    draft.species_ref = entryOf(srd, 'species', 'tiefling').ref
    draft.subspecies_ref = entryOf(srd, 'subspecies', 'fiendish-legacy-infernal').ref
    draft.species_size = ''
    expect(validateWizardStep('species', draft, srd)).toBe('Выберите размер')
    draft.species_size = 'Small'
    expect(validateWizardStep('species', draft, srd)).toBeNull()
    draft.species_size = 'Medium'
    expect(validateWizardStep('species', draft, srd)).toBeNull()
  })

  it('validates background bonus distributions', () => {
    const draft = makeWizardDraft()
    const sageData = backgroundDataOf(entryOf(srd, 'backgrounds', 'sage'))!
    const choices = backgroundAbilityChoices(entryOf(srd, 'backgrounds', 'sage'))
    expect(choices).toEqual(sageData.ability_scores)

    expect(validateWizardStep('background', draft, srd)).toBeNull()

    draft.background_bonus_mode = '1+1+1'
    draft.background_bonuses = defaultBackgroundBonuses('1+1+1', choices)
    expect(validateWizardStep('background', draft, srd)).toBeNull()

    draft.background_bonus_mode = '2+1'
    expect(validateWizardStep('background', draft, srd)).toBe(
      'Распределите бонусы характеристик предыстории',
    )

    draft.background_bonuses = { str: 0, dex: 0, con: 2, int: 0, wis: 1, cha: 0 }
    expect(validateWizardStep('background', draft, srd)).toBeNull()
  })

  it('validates point buy, standard array and manual abilities', () => {
    const draft = makeWizardDraft()
    expect(validateWizardStep('abilities', draft, srd)).toBeNull()

    draft.base_abilities = { ...draft.base_abilities, str: 9 }
    expect(validateWizardStep('abilities', draft, srd)).toMatch(/Осталось очков/)

    draft.ability_method = 'standard_array'
    draft.base_abilities = defaultBaseAbilities('standard_array')
    expect(validateWizardStep('abilities', draft, srd)).toBeNull()
    draft.base_abilities = { ...draft.base_abilities, str: 16 }
    expect(validateWizardStep('abilities', draft, srd)).toMatch(/стандартного набора/)

    draft.ability_method = 'manual'
    draft.base_abilities = { str: 1, dex: 1, con: 1, int: 1, wis: 1, cha: 1 }
    expect(validateWizardStep('abilities', draft, srd)).toBeNull()
    draft.base_abilities = { str: 10, dex: 10, con: 30, int: 10, wis: 10, cha: 10 }
    expect(validateWizardStep('abilities', draft, srd)).toMatch(/выше 30/)
    draft.base_abilities = { str: 0, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }
    expect(validateWizardStep('abilities', draft, srd)).toMatch(/от 1 до 30/)
  })

  it('validates tools, skills, languages and spells limits', () => {
    const draft = makeWizardDraft()
    expect(validateWizardStep('skills', draft, srd)).toBeNull()
    draft.class_skills = ['arcana']
    expect(validateWizardStep('skills', draft, srd)).toBe('Выберите навыков класса: 2')
    draft.class_skills = ['arcana', 'history', 'insight']
    expect(validateWizardStep('skills', draft, srd)).toBe('Выберите навыков класса: 2')
    draft.class_skills = ['arcana', 'history']

    const available = classSpellsFor(classDataOf(entryOf(srd, 'classes', 'wizard')), srd.spells)
    draft.spells = [...draft.spells, available.levelOne[4]!.ref]
    expect(validateWizardStep('spells', draft, srd)).toBe('Заклинаний 1 круга можно выбрать не больше 4')
    draft.spells = draft.spells.slice(0, 4)
    draft.cantrips = [...draft.cantrips, available.cantrips[3]!.ref]
    expect(validateWizardStep('spells', draft, srd)).toBe('Заговоров можно выбрать не больше 3')
    draft.cantrips = draft.cantrips.slice(0, 3)
    expect(validateWizardStep('spells', draft, srd)).toBeNull()
  })

  it('requires every equipment group, slot and class weapon mastery', () => {
    const draft = makeWizardDraft()
    const wizardData = classDataOf(entryOf(srd, 'classes', 'wizard'))!
    draft.equipment_choices = {}
    expect(validateWizardStep('equipment', draft, srd)).toBe(
      'Выберите вариант стартового снаряжения',
    )
    draft.equipment_choices = { [wizardData.starting_equipment.groups[0]!.key]: 'A' }
    draft.background_equipment_option = null
    expect(validateWizardStep('equipment', draft, srd)).toBe(
      'Выберите вариант снаряжения предыстории',
    )

    const fighterDraft = createEmptyDraft('u1', 'dnd5e-2024')
    const fighter = entryOf(srd, 'classes', 'fighter')
    const fighterData = classDataOf(fighter)!
    fighterDraft.class_ref = fighter.ref
    for (const group of fighterData.starting_equipment.groups) {
      fighterDraft.equipment_choices[group.key] = 'manual'
    }
    const allowed = equipmentForClass(fighterData, srd.equipment).weaponMasteries
    expect(allowed).toEqual(['Cleave', 'Graze', 'Nick', 'Push', 'Sap', 'Slow', 'Topple', 'Vex'])
    expect(validateWizardStep('equipment', fighterDraft, srd)).toBe(
      'Выберите свойств мастерства оружия: 3',
    )
    fighterDraft.weapon_mastery = allowed.slice(0, 3)
    expect(validateWizardStep('equipment', fighterDraft, srd)).toBeNull()
    fighterDraft.weapon_mastery = ['Cleave', 'Cleave', 'Graze']
    expect(validateWizardStep('equipment', fighterDraft, srd)).toBe(
      'Выберите свойств мастерства оружия: 3',
    )
    fighterDraft.weapon_mastery = ['Cleave', 'Graze', 'Unknown']
    expect(validateWizardStep('equipment', fighterDraft, srd)).toBe(
      'Выберите свойств мастерства оружия: 3',
    )
  })

  it('builds a 2024 fighter with weapon mastery and manual equipment', () => {
    const draft = createEmptyDraft('u1', 'dnd5e-2024')
    const fighter = entryOf(srd, 'classes', 'fighter')
    const fighterData = classDataOf(fighter)!
    draft.class_ref = fighter.ref
    draft.name = 'Воин'
    draft.ability_method = 'manual'
    draft.base_abilities = { str: 16, dex: 12, con: 14, int: 8, wis: 10, cha: 10 }
    for (const group of fighterData.starting_equipment.groups) {
      draft.equipment_choices[group.key] = 'manual'
    }
    const allowed = equipmentForClass(fighterData, srd.equipment).weaponMasteries
    draft.weapon_mastery = allowed.slice(0, 3)
    const sword = equipmentEntryToInventory(entryOf(srd, 'equipment', 'longsword'))
    draft.manual_inventory.push(
      { ...sword, qty: 1 },
      { ...sword, id: uid(), qty: 2 },
      manualItem({ name: 'Факел', qty: 1 }),
      manualItem({ name: 'Факел', qty: 1 }),
    )
    draft.equipment_notes = 'Кинжал ×2\nФакел x1'

    expect(validateWizardStep('class', draft, srd)).toBeNull()
    expect(validateWizardStep('equipment', draft, srd)).toBeNull()
    expect(validateWizardStep('finish', draft, srd)).toBeNull()

    const built = buildWizardCharacter(draft, srd)
    expect(built.errors).toEqual([])
    const data = built.data
    assertCommonSheet(data)
    expect(data.classes[0]!.weapon_mastery).toEqual(allowed.slice(0, 3))
    expect(data.classes[0]!.spellcasting_ability).toBeNull()
    expect(data.species).toBeNull()
    expect(data.background).toBeNull()
    expect(data.combat.current_hp).toBe(12)
    expect(data.combat.hit_dice_remaining).toEqual({ d10: 1 })
    expect(data.saving_throws.str).toBe(true)
    expect(data.saving_throws.con).toBe(true)
    expect(data.saving_throws.dex).toBe(false)
    expect(data.features.length).toBeGreaterThan(0)
    expect(data.spellcasting.spells).toEqual([])

    const swordRow = data.inventory.find((item) => item.ref === sword.ref)
    expect(swordRow?.qty).toBe(3)
    expect(data.inventory.find((item) => item.name === 'Факел')?.qty).toBe(3)
    expect(data.inventory.find((item) => item.name === 'Кинжал')?.qty).toBe(2)
    expect(data.inventory).toHaveLength(3)
  })
})

describe('2014 wizard flow', () => {
  const srd = loadBundle('dnd5e-2014')

  function makeClericDraft(): WizardDraft {
    const draft = createEmptyDraft('u1', 'dnd5e-2014')
    draft.class_ref = entryOf(srd, 'classes', 'cleric').ref
    draft.subclass_ref = entryOf(srd, 'subclasses', 'life').ref
    const halfElf = entryOf(srd, 'species', 'half-elf')
    draft.species_ref = halfElf.ref
    const info = entryOf(srd, 'species', 'half-elf').data.ability_bonus_choices as {
      from: AbilityKey[]
    }
    draft.species_bonus_choices = { [info.from[0]!]: 1, [info.from[1]!]: 1 }
    draft.background_ref = entryOf(srd, 'backgrounds', 'acolyte').ref
    draft.base_abilities = { str: 8, dex: 15, con: 15, int: 8, wis: 15, cha: 8 }
    draft.class_skills = ['history', 'medicine']
    draft.languages_chosen = DEFAULT_LANGUAGES.slice(0, 3)
    const clericData = classDataOf(entryOf(srd, 'classes', 'cleric'))!
    for (const group of clericData.starting_equipment.groups) {
      draft.equipment_choices[group.key] = 'manual'
    }
    const firstGroup = clericData.starting_equipment.groups[0]!
    draft.equipment_choices[firstGroup.key] = firstGroup.options[0]!.key
    const available = classSpellsFor(clericData, srd.spells)
    draft.cantrips = available.cantrips.slice(0, 3).map((entry) => entry.ref)
    draft.spells = available.levelOne.slice(0, 3).map((entry) => entry.ref)
    draft.name = 'Элара'
    draft.avatar_color = AVATAR_PALETTE[3]!
    return draft
  }

  it('requires a level-1 subclass only for eligible 2014 classes', () => {
    const draft = makeClericDraft()
    expect(validateWizardStep('class', draft, srd)).toBeNull()
    draft.subclass_ref = null
    expect(validateWizardStep('class', draft, srd)).toBe('Выберите подкласс')

    const wizardDraft = createEmptyDraft('u1', 'dnd5e-2014')
    wizardDraft.class_ref = entryOf(srd, 'classes', 'wizard').ref
    expect(validateWizardStep('class', wizardDraft, srd)).toBeNull()

    const fighterDraft = createEmptyDraft('u1', 'dnd5e-2014')
    fighterDraft.class_ref = entryOf(srd, 'classes', 'fighter').ref
    expect(validateWizardStep('class', fighterDraft, srd)).toBeNull()
  })

  it('validates species ability choices and language requirements', () => {
    const draft = makeClericDraft()
    const halfElfData = entryOf(srd, 'species', 'half-elf').data
    const info = halfElfData.ability_bonus_choices as {
      choose: number
      amount: number
      from: AbilityKey[]
    }
    expect(validateWizardStep('species', draft, srd)).toBeNull()

    draft.species_bonus_choices = { [info.from[0]!]: 1 }
    expect(validateWizardStep('species', draft, srd)).toBe(`Выберите ${info.choose} характеристики для бонуса`)
    draft.species_bonus_choices = {
      [info.from[0]!]: 1,
      [info.from[1]!]: 1,
      [info.from[2]!]: 1,
    }
    expect(validateWizardStep('species', draft, srd)).toBe(`Выберите ${info.choose} характеристики для бонуса`)
    draft.species_bonus_choices = { [info.from[0]!]: 1, [info.from[1]!]: 1 }
    draft.species_bonus_choices[ABILITY_KEYS.find((key) => !info.from.includes(key))!] = 1
    expect(validateWizardStep('species', draft, srd)).toBe(`Выберите ${info.choose} характеристики для бонуса`)

    draft.species_bonus_choices = { [info.from[0]!]: 1, [info.from[1]!]: 1 }
    expect(validateWizardStep('species', draft, srd)).toBeNull()

    expect(validateWizardStep('skills', draft, srd)).toBeNull()
    draft.languages_chosen = DEFAULT_LANGUAGES.slice(0, 2)
    expect(validateWizardStep('skills', draft, srd)).toBe('Выберите языки: 3')
    draft.languages_chosen = DEFAULT_LANGUAGES.slice(0, 4)
    expect(validateWizardStep('skills', draft, srd)).toBe('Выберите языки: 3')
    draft.languages_chosen = DEFAULT_LANGUAGES.slice(0, 3)
    expect(validateWizardStep('skills', draft, srd)).toBeNull()

    draft.class_skills = ['history']
    expect(validateWizardStep('skills', draft, srd)).toBe('Выберите навыков класса: 2')
    draft.class_skills = ['history', 'medicine']
    expect(validateWizardStep('skills', draft, srd)).toBeNull()
  })

  it('builds a 2014 half-elf cleric of the Life Domain', () => {
    const draft = makeClericDraft()
    for (const step of wizardSteps(true)) {
      expect(validateWizardStep(step, draft, srd), step).toBeNull()
    }
    const built = buildWizardCharacter(draft, srd)
    expect(built.errors).toEqual([])
    const data = built.data
    assertCommonSheet(data)

    const cleric = entryOf(srd, 'classes', 'cleric')
    const clericData = classDataOf(cleric)!
    const life = entryOf(srd, 'subclasses', 'life')
    const halfElf = entryOf(srd, 'species', 'half-elf')
    const acolyte = entryOf(srd, 'backgrounds', 'acolyte')
    const acolyteData = backgroundDataOf(acolyte)!

    const cls = data.classes[0]!
    expect(cls.ref).toBe(cleric.ref)
    expect(cls.name).toBe('Cleric')
    expect(cls.level).toBe(1)
    expect(cls.hit_die).toBe('d8')
    expect(cls.subclass).toEqual({ ref: life.ref, name: life.name })
    expect(cls.weapon_mastery).toEqual([])
    expect(cls.spellcasting_ability).toBe('wis')

    const species = data.species!
    expect(species.ref).toBe(halfElf.ref)
    expect(species.lineage).toBe('')
    expect(species.size).toBe('Medium')
    expect(species.speed).toBe(30)
    expect(species.ability_bonuses).toEqual(
      speciesBonuses(draft, halfElf, null),
    )
    expect(species.ability_bonuses.cha).toBe(2)
    expect(species.traits.some((trait) => typeof trait === 'string' && trait.length > 0)).toBe(true)

    expect(data.abilities).toEqual(finalAbilities(draft, srd))
    expect(data.abilities.con).toBe(15)
    expect(data.abilities.wis).toBe(15)
    expect(data.abilities.cha).toBe(10)
    expect(data.abilities.str).toBe(9)
    expect(data.abilities.dex).toBe(16)

    expect(data.background!.origin_feat).toBeNull()
    expect(data.background!.ability_bonuses).toEqual(backgroundBonusesOf(draft))
    expect(data.background!.ability_bonuses.cha).toBe(0)
    expect(data.background!.skill_proficiencies).toEqual(['insight', 'religion'])
    expect(data.background!.equipment_option).toBeNull()

    expect(data.saving_throws.wis).toBe(true)
    expect(data.saving_throws.cha).toBe(true)
    expect(data.skills.history).toBe('proficient')
    expect(data.skills.medicine).toBe('proficient')
    expect(data.skills.insight).toBe('proficient')
    expect(data.skills.religion).toBe('proficient')

    const fixedLanguages = (halfElf.data.languages as string[]).filter(Boolean)
    expect(data.proficiencies.languages).toEqual([
      ...fixedLanguages,
      ...DEFAULT_LANGUAGES.slice(0, 3),
    ])
    expect(data.proficiencies.armor).toEqual(clericData.proficiencies.armor)
    expect(data.proficiencies.weapons).toEqual(clericData.proficiencies.weapons)

    expect(data.combat.current_hp).toBe(10)
    expect(data.combat.hit_dice_remaining).toEqual({ d8: 1 })

    expect(spellLimits('dnd5e-2014', clericData, data.abilities)).toEqual({
      cantrips: 3,
      spells: 3,
      mode: 'prepared',
    })
    expect(data.spellcasting.spells).toHaveLength(6)
    expect(data.spellcasting.spells.slice(0, 3).every((spell) => spell.level === 0)).toBe(true)
    expect(data.spellcasting.spells.slice(3).every((spell) => spell.level === 1)).toBe(true)
    expect(data.spellcasting.spells.every((spell) => spell.source_class === 'Cleric')).toBe(true)

    const featureNames = data.features.map((feature) => feature.name)
    expect(featureNames).toContain('Disciple of Life')
    expect(featureNames).toContain('Bonus Proficiency')
    expect(acolyteData.feature?.name).toBeTruthy()
    expect(featureNames).toContain(acolyteData.feature!.name)
    for (const feature of clericData.features.filter((row) => row.level === 1)) {
      expect(featureNames).toContain(feature.name)
    }
    expect(data.features.some((feature) => feature.source === 'Cleric · Life')).toBe(true)

    const firstGroup = clericData.starting_equipment.groups[0]!
    const firstOption = firstGroup.options[0]!
    for (const item of firstOption.items) {
      expect(data.inventory.some((row) => row.ref === `srd-5.1:equipment:${item.slug}`)).toBe(true)
    }
    for (const item of acolyteData.equipment.fixed) {
      expect(data.inventory.some((row) => row.ref === `srd-5.1:equipment:${item.slug}`)).toBe(true)
    }
    expect(data.inventory.find((row) => row.name === 'Золото (зм)')?.qty).toBe(15)
  })

  it('validates slot choices for 2014 starting equipment', () => {
    const draft = createEmptyDraft('u1', 'dnd5e-2014')
    const fighter = entryOf(srd, 'classes', 'fighter')
    const fighterData = classDataOf(fighter)!
    draft.class_ref = fighter.ref
    const groups = fighterData.starting_equipment.groups
    for (const group of groups) {
      draft.equipment_choices[group.key] = 'manual'
    }
    const slotGroup = groups.find((group) =>
      group.options.some((option) => option.slots.length > 0),
    )!
    const slotOption = slotGroup.options.find((option) => option.slots.length > 0)!
    draft.equipment_choices[slotGroup.key] = slotOption.key

    expect(validateWizardStep('equipment', draft, srd)).toBe(
      'Выберите предмет из предложенных вариантов',
    )
    slotOption.slots.forEach((slot, slotIndex) => {
      draft.slot_choices[`${slotGroup.key}:${slotIndex}`] = slot.options
        .slice(0, Math.max(1, slot.choose))
        .map((option) => option.slug)
    })
    expect(validateWizardStep('equipment', draft, srd)).toBeNull()

    const built = buildWizardCharacter(
      { ...draft, name: 'Мечник', ability_method: 'manual', base_abilities: { str: 15, dex: 12, con: 14, int: 8, wis: 10, cha: 10 } },
      srd,
    )
    expect(built.errors).toEqual([])
    for (const [, slugs] of Object.entries(draft.slot_choices)) {
      for (const slug of slugs) {
        expect(built.data.inventory.some((row) => row.ref === `srd-5.1:equipment:${slug}`)).toBe(
          true,
        )
      }
    }
    expect(built.data.classes[0]!.weapon_mastery).toEqual([])
    expect(built.data.classes[0]!.spellcasting_ability).toBeNull()
  })

  it('offers no spells step or spells for 2014 paladin', () => {
    const draft = createEmptyDraft('u1', 'dnd5e-2014')
    const paladin = entryOf(srd, 'classes', 'paladin')
    draft.class_ref = paladin.ref
    draft.name = 'Паладин'
    expect(levelOneCasterData(classDataOf(paladin))).toBeNull()
    expect(wizardSteps(levelOneCasterData(classDataOf(paladin)) !== null)).not.toContain('spells')
    expect(validateWizardStep('spells', draft, srd)).toBeNull()
    draft.spells = ['srd-5.1:spell:shield-of-faith']
    const built = buildWizardCharacter(draft, srd)
    expect(built.errors).toEqual([])
    expect(built.data.spellcasting.spells).toEqual([])
    expect(built.data.classes[0]!.spellcasting_ability).toBeNull()
  })
})

describe('wizard helpers and edge cases', () => {
  it('parses manual equipment lines', () => {
    expect(parseManualItems('Кинжал ×2\nВерёвка (50 фт.)\n\nСвеча x3\nЩит * 1')).toEqual([
      { name: 'Кинжал', qty: 2 },
      { name: 'Верёвка (50 фт.)', qty: 1 },
      { name: 'Свеча', qty: 3 },
      { name: 'Щит', qty: 1 },
    ])
    expect(parseManualItems('   \n ')).toEqual([])
  })

  it('reports missing class and name during build', () => {
    const srd = loadBundle('dnd5e-2024')
    const draft = createEmptyDraft('u1', 'dnd5e-2024')
    const built = buildWizardCharacter(draft, srd)
    expect(built.errors).toContain('Введите имя персонажа')
    expect(built.errors).toContain('Выберите класс')
    expect(built.data.classes).toEqual([])
  })

  it('validates finish name length and trims names', () => {
    const srd = loadBundle('dnd5e-2024')
    const draft = createEmptyDraft('u1', 'dnd5e-2024')
    draft.class_ref = entryOf(srd, 'classes', 'fighter').ref
    expect(validateWizardStep('finish', draft, srd)).toBe('Введите имя персонажа')
    draft.name = '  Воин  '
    expect(validateWizardStep('finish', draft, srd)).toBeNull()
    draft.name = 'x'.repeat(101)
    expect(validateWizardStep('finish', draft, srd)).toBe(
      'Имя не должно превышать 100 символов',
    )
  })

  it('ignores stale subclass selection when building a 2024 character', () => {
    const srd = loadBundle('dnd5e-2024')
    const draft = createEmptyDraft('u1', 'dnd5e-2024')
    draft.class_ref = entryOf(srd, 'classes', 'cleric').ref
    draft.subclass_ref = entryOf(srd, 'subclasses', 'life-domain').ref
    draft.name = 'Жрец'
    for (const group of classDataOf(entryOf(srd, 'classes', 'cleric'))!.starting_equipment.groups) {
      draft.equipment_choices[group.key] = 'manual'
    }
    const built = buildWizardCharacter(draft, srd)
    expect(built.errors).toEqual([])
    expect(built.data.classes[0]!.subclass).toBeNull()
  })

  it('chooses the default background bonuses for 2024', () => {
    const srd = loadBundle('dnd5e-2024')
    const sage = entryOf(srd, 'backgrounds', 'sage')
    const choices = backgroundAbilityChoices(sage)
    expect(defaultBackgroundBonuses('2+1', choices)).toEqual({
      str: 0,
      dex: 0,
      con: 2,
      int: 1,
      wis: 0,
      cha: 0,
    })
    expect(defaultBackgroundBonuses('1+1+1', choices)).toEqual({
      str: 0,
      dex: 0,
      con: 1,
      int: 1,
      wis: 1,
      cha: 0,
    })
    expect(defaultBackgroundBonuses('2+1', [])).toEqual({
      str: 0,
      dex: 0,
      con: 0,
      int: 0,
      wis: 0,
      cha: 0,
    })
  })
})
