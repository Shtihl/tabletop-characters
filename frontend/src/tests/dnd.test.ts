import { describe, expect, it } from 'vitest'

import {
  AVATAR_PALETTE,
  abilityModifier,
  cloneDndData,
  createManualAttack,
  createManualClass,
  createManualFeature,
  createManualInventoryItem,
  createManualSpell,
  deterministicAvatarColor,
  emptyDndData,
  emptySkills,
  equipmentEntryToAttack,
  equipmentEntryToInventory,
  featureEntryToFeature,
  formatSigned,
  normalizeDndData,
  slugify,
  spellEntryToSpell,
} from '@/shared/dnd'
import type { SrdEntry } from '@/shared/srd'

function srdEntry(overrides: Partial<SrdEntry>): SrdEntry {
  const kind = overrides.kind ?? 'equipment'
  const slug = overrides.slug ?? 'longsword'
  const version = overrides.content_version ?? 'srd-5.2'
  return {
    ref: `${version}:${kind}:${slug}`,
    ruleset_code: 'dnd5e-2024',
    content_version: version,
    kind,
    slug,
    name: 'Longsword',
    summary: '',
    source: 'SRD 5.2',
    license: 'CC BY 4.0',
    data: {},
    ...overrides,
  }
}

describe('dnd helpers', () => {
  it('calculates ability modifiers and signed values', () => {
    expect(abilityModifier(10)).toBe(0)
    expect(abilityModifier(11)).toBe(0)
    expect(abilityModifier(8)).toBe(-1)
    expect(abilityModifier(15)).toBe(2)
    expect(abilityModifier(20)).toBe(5)
    expect(formatSigned(0)).toBe('+0')
    expect(formatSigned(3)).toBe('+3')
    expect(formatSigned(-2)).toBe('-2')
  })

  it('picks a deterministic avatar color from the palette', () => {
    const first = deterministicAvatarColor('Арамиль')
    expect(AVATAR_PALETTE).toContain(first)
    expect(deterministicAvatarColor('Арамиль')).toBe(first)
    expect(deterministicAvatarColor('  Арамиль  ')).toBe(first)
    expect(AVATAR_PALETTE).toContain(deterministicAvatarColor('Другой персонаж'))
  })

  it('builds slugified names', () => {
    expect(slugify('  Fire Bolt!  ')).toBe('fire-bolt')
    expect(slugify('Свет')).toBeTruthy()
    expect(slugify('***')).toBe('')
  })

  it('clones and normalizes sheet data defensively', () => {
    const base = emptyDndData(AVATAR_PALETTE[1])
    const copy = cloneDndData(base)
    copy.abilities.str = 16
    copy.combat.current_hp = 12
    expect(base.abilities.str).toBe(10)
    expect(base.combat.current_hp).toBe(0)

    const normalized = normalizeDndData({
      avatar_color: AVATAR_PALETTE[2],
      abilities: { dex: 14 },
      skills: { stealth: 'expertise' },
      classes: [{ name: 'Rogue', level: 3 }],
      inventory: [{ name: 'Кинжал', qty: 2 }],
    })
    expect(normalized.avatar_color).toBe(AVATAR_PALETTE[2])
    expect(normalized.abilities.str).toBe(10)
    expect(normalized.abilities.dex).toBe(14)
    expect(normalized.skills.stealth).toBe('expertise')
    expect(normalized.skills.arcana).toBe('none')
    expect(normalized.classes).toHaveLength(1)
    expect(normalized.inventory).toHaveLength(1)
    expect(normalized.combat.death_saves).toEqual({ successes: 0, failures: 0 })
    expect(normalized.spellcasting.slots_used).toEqual({})
  })
})

describe('manual factories', () => {
  it('creates empty manual entries with unique ids', () => {
    const cls = createManualClass()
    expect(cls.ref).toBeNull()
    expect(cls.level).toBe(1)
    expect(cls.hit_die).toBeTruthy()

    const attack = createManualAttack()
    expect(attack.ref).toBeNull()
    expect(attack.name).toBe('')

    const spell = createManualSpell()
    expect(spell.ref).toBeNull()
    expect(spell.source_class).toBeNull()

    const feature = createManualFeature()
    expect(feature.ref).toBeNull()
    expect(feature.uses).toBeNull()

    const item = createManualInventoryItem()
    expect(item.ref).toBeNull()
    expect(item.qty).toBe(1)

    expect(new Set([attack.id, spell.id, feature.id, item.id]).size).toBe(4)
  })
})

describe('SRD converters', () => {
  it('converts equipment to inventory with armor snapshot', () => {
    const item = equipmentEntryToInventory(
      srdEntry({
        slug: 'chain-mail',
        name: 'Chain Mail',
        data: {
          category: 'armor',
          weight: 55,
          armor: { base_ac: 16, max_dex: 0, strength_req: 13 },
        },
      }),
      2,
    )
    expect(item.ref).toBe('srd-5.2:equipment:chain-mail')
    expect(item.name).toBe('Chain Mail')
    expect(item.qty).toBe(2)
    expect(item.weight).toBe(55)
    expect(item.category).toBe('armor')
    expect(item.armor).toEqual({ base_ac: 16, max_dex: 0, strength_req: 13 })
    expect(item.equipped).toBe(false)

    const shield = equipmentEntryToInventory(
      srdEntry({
        slug: 'shield',
        name: 'Shield',
        data: {
          category: 'shield',
          weight: 6,
          armor: { base_ac: 2, max_dex: null, strength_req: null },
        },
      }),
    )
    expect(shield.category).toBe('shield')
    expect(shield.armor).toEqual({ base_ac: 2, max_dex: null, strength_req: null })

    const gear = equipmentEntryToInventory(
      srdEntry({ slug: 'rope', name: 'Rope', data: { category: 'gear', weight: 5 } }),
    )
    expect(gear.armor).toBeNull()
    expect(gear.qty).toBe(1)
  })

  it('maps weapon properties to attack ability and notes', () => {
    const finesse = equipmentEntryToAttack(
      srdEntry({
        slug: 'rapier',
        name: 'Rapier',
        data: {
          category: 'weapon',
          weapon_range: 'Melee',
          damage_dice: '1d8',
          damage_type: 'Piercing',
          properties: ['Finesse'],
          property_slugs: ['finesse'],
          mastery: 'Vex',
        },
      }),
      { str: 10, dex: 16, con: 10, int: 10, wis: 10, cha: 10 },
    )
    expect(finesse.ability).toBe('dex')
    expect(finesse.damage_dice).toBe('1d8')
    expect(finesse.damage_type).toBe('piercing')
    expect(finesse.proficient).toBe(true)
    expect(finesse.notes).toBe('Mastery: Vex')

    const strongFinesse = equipmentEntryToAttack(
      srdEntry({
        slug: 'dagger',
        name: 'Dagger',
        data: {
          weapon_range: 'Melee',
          damage_dice: '1d4',
          damage_type: 'Piercing',
          properties: ['Finesse', 'Light'],
          property_slugs: ['finesse', 'light'],
        },
      }),
      { str: 18, dex: 12, con: 10, int: 10, wis: 10, cha: 10 },
    )
    expect(strongFinesse.ability).toBe('str')

    const ranged = equipmentEntryToAttack(
      srdEntry({
        slug: 'longbow',
        name: 'Longbow',
        data: {
          weapon_range: 'Ranged',
          damage_dice: '1d8',
          damage_type: 'Piercing',
          properties: [],
          property_slugs: [],
        },
      }),
    )
    expect(ranged.ability).toBe('dex')
    expect(ranged.versatile_dice).toBe('')
  })

  it('converts spells and truncates long descriptions', () => {
    const spell = spellEntryToSpell(
      srdEntry({
        kind: 'spell',
        slug: 'shield',
        name: 'Shield',
        data: {
          level: 1,
          school: 'Abjuration',
          casting_time: 'Reaction',
          range: 'Self',
          components: 'V, S',
          material: '',
          duration: '1 round',
          concentration: false,
          ritual: false,
          description: 'x'.repeat(5000),
        },
      }),
      'Wizard',
    )
    expect(spell.ref).toBe('srd-5.2:spell:shield')
    expect(spell.source_class).toBe('Wizard')
    expect(spell.level).toBe(1)
    expect(spell.prepared).toBe(true)
    expect(spell.components).toBe('V, S')
    expect(spell.description).toHaveLength(4000)
  })

  it('converts class feature entries', () => {
    const feature = featureEntryToFeature(
      srdEntry({
        kind: 'feature',
        slug: 'second-wind',
        name: 'Second Wind',
        data: {
          class_name: 'Fighter',
          subclass_name: '',
          description: 'y'.repeat(2500),
        },
      }),
    )
    expect(feature.source).toBe('Fighter')
    expect(feature.notes).toHaveLength(2000)
    expect(feature.uses).toBeNull()
  })
})

describe('sheet defaults', () => {
  it('starts with all skills untrained', () => {
    const skills = emptySkills()
    expect(Object.values(skills).every((state) => state === 'none')).toBe(true)
    expect(skills.athletics).toBe('none')
    expect(skills.sleight_of_hand).toBe('none')
  })
})
