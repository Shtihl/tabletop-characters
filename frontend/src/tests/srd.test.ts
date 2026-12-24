import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  clearSrdCache,
  entryDescription,
  entryFacts,
  fetchAllSrdEntries,
  fetchSrdEntry,
  ruAbility,
  ruSkill,
  searchSrdEntries,
  type SrdEntry,
} from '@/shared/srd'

function makeEntry(overrides: Partial<SrdEntry> = {}): SrdEntry {
  return {
    ref: 'srd-5.2:equipment:longsword',
    ruleset_code: 'dnd5e-2024',
    content_version: 'srd-5.2',
    kind: 'equipment',
    slug: 'longsword',
    name: 'Longsword',
    summary: 'Martial melee weapon',
    source: 'SRD 5.2',
    license: 'CC BY 4.0',
    data: {},
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

afterEach(() => {
  clearSrdCache()
})

describe('SRD labels and facts', () => {
  it('returns Russian labels with fallbacks', () => {
    expect(ruAbility('str')).toBe('Сила')
    expect(ruAbility('cha')).toBe('Харизма')
    expect(ruAbility('unknown')).toBe('unknown')
    expect(ruSkill('sleight_of_hand')).toBe('Ловкость рук')
    expect(ruSkill('custom')).toBe('custom')
  })

  it('builds facts for classes', () => {
    const facts = entryFacts(
      makeEntry({
        kind: 'class',
        slug: 'wizard',
        name: 'Wizard',
        data: {
          hit_die: 'd6',
          saving_throws: ['int', 'wis'],
          spellcasting: { ability: 'int', type: 'full' },
        },
      }),
    )
    expect(facts).toEqual([
      { label: 'Кость хитов', value: 'd6' },
      { label: 'Спасброски', value: 'Интеллект, Мудрость' },
      { label: 'Заклинания', value: 'Интеллект · полный заклинатель' },
    ])
  })

  it('builds facts for species, backgrounds, spells and equipment', () => {
    const species = entryFacts(
      makeEntry({
        kind: 'species',
        slug: 'tiefling',
        data: {
          size: 'Medium',
          speed: 30,
          subspecies: [{ slug: 'a', name: 'Abyssal' }, { slug: 'b', name: 'Infernal' }],
        },
      }),
    )
    expect(species).toEqual([
      { label: 'Размер', value: 'Medium' },
      { label: 'Скорость', value: '30 фт.' },
      { label: 'Линии', value: 'Abyssal, Infernal' },
    ])

    const background = entryFacts(
      makeEntry({
        kind: 'background',
        slug: 'sage',
        data: {
          ability_scores: ['con', 'int', 'wis'],
          origin_feat: 'Magic Initiate (Wizard)',
          skill_proficiencies: ['arcana', 'history'],
        },
      }),
    )
    expect(background).toEqual([
      { label: 'Характеристики', value: 'Телосложение, Интеллект, Мудрость' },
      { label: 'Черта происхождения', value: 'Magic Initiate (Wizard)' },
      { label: 'Навыки', value: 'Аркана, История' },
    ])

    const spell = entryFacts(
      makeEntry({
        kind: 'spell',
        slug: 'fireball',
        data: {
          level: 3,
          school: 'Evocation',
          casting_time: 'Action',
          range: '150 feet',
          damage_dice: '8d6',
          damage_type: 'Fire',
          concentration: false,
          ritual: false,
        },
      }),
    )
    expect(spell).toEqual([
      { label: 'Круг', value: '3' },
      { label: 'Школа', value: 'Evocation' },
      { label: 'Время', value: 'Action' },
      { label: 'Дистанция', value: '150 feet' },
      { label: 'Урон', value: '8d6 (Fire)' },
    ])

    const cantrip = entryFacts(
      makeEntry({
        kind: 'spell',
        slug: 'light',
        data: { level: 0, concentration: true, ritual: true },
      }),
    )
    expect(cantrip).toContainEqual({ label: 'Круг', value: 'Заговор' })
    expect(cantrip).toContainEqual({ label: 'Концентрация', value: 'да' })
    expect(cantrip).toContainEqual({ label: 'Ритуал', value: 'да' })

    const weapon = entryFacts(
      makeEntry({
        data: {
          category: 'weapon',
          weapon_category: 'Martial',
          weapon_range: 'Melee',
          damage_dice: '1d8',
          damage_type: 'Slashing',
          versatile_dice: '1d10',
          properties: ['Versatile'],
          mastery: 'Sap',
          weight: 3,
          cost: { quantity: 15, unit: 'gp' },
        },
      }),
    )
    expect(weapon).toEqual([
      { label: 'Оружие', value: 'Martial · Melee · 1d8 · Slashing · универсальное 1d10' },
      { label: 'Свойства', value: 'Versatile' },
      { label: 'Мастерство', value: 'Sap' },
      { label: 'Вес', value: '3 фнт.' },
      { label: 'Цена', value: '15 зм' },
    ])

    const armor = entryFacts(
      makeEntry({
        data: {
          category: 'armor',
          armor: { base_ac: 16, max_dex: 0, strength_req: 13 },
          weight: 55,
          cost: { quantity: 75, unit: 'gp' },
        },
      }),
    )
    expect(armor).toEqual([
      { label: 'Класс брони', value: '16' },
      { label: 'Макс. ЛОВ', value: '0' },
      { label: 'Требование силы', value: '13' },
      { label: 'Вес', value: '55 фнт.' },
      { label: 'Цена', value: '75 зм' },
    ])
  })

  it('chooses description sources with fallbacks', () => {
    expect(
      entryDescription(makeEntry({ data: { description: 'Direct', flavor: 'Flavor' } })),
    ).toBe('Direct')
    expect(entryDescription(makeEntry({ data: { flavor: 'Flavor' } }))).toBe('Flavor')
    expect(
      entryDescription(makeEntry({ data: { feature: { description: 'Feature text' } } })),
    ).toBe('Feature text')
    expect(entryDescription(makeEntry({ data: {} }))).toBe('Martial melee weapon')
  })
})

describe('SRD API client', () => {
  it('pages through all entries and caches the result', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('offset=0')) {
        return jsonResponse({
          items: [makeEntry({ ref: 'srd-5.2:equipment:a', slug: 'a' })],
          total: 2,
          offset: 0,
          limit: 200,
        })
      }
      if (url.includes('offset=1')) {
        return jsonResponse({
          items: [makeEntry({ ref: 'srd-5.2:equipment:b', slug: 'b' })],
          total: 2,
          offset: 1,
          limit: 200,
        })
      }
      throw new Error(`Unexpected URL ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)

    const items = await fetchAllSrdEntries('dnd5e-2024', 'equipment')
    expect(items.map((entry) => entry.slug)).toEqual(['a', 'b'])
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const firstUrl = String(fetchMock.mock.calls[0]?.[0])
    expect(firstUrl).toContain('/api/v1/srd/dnd5e-2024/entries?kind=equipment&offset=0&limit=200')

    const cached = await fetchAllSrdEntries('dnd5e-2024', 'equipment')
    expect(cached).toBe(items)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('drops failed cache entries so retry issues a new request', async () => {
    let calls = 0
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => {
      calls += 1
      if (calls === 1) {
        return jsonResponse({ detail: 'Сервис недоступен' }, 503)
      }
      return jsonResponse({
        items: [makeEntry({ ref: 'srd-5.1:equipment:club', slug: 'club' })],
        total: 1,
        offset: 0,
        limit: 200,
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchAllSrdEntries('dnd5e-2014', 'equipment')).rejects.toThrow()
    const items = await fetchAllSrdEntries('dnd5e-2014', 'equipment')
    expect(items).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('requests a single entry and encodes path segments', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      jsonResponse(makeEntry({ ref: 'srd-5.2:spell:fire-bolt', kind: 'spell', slug: 'fire-bolt' })),
    )
    vi.stubGlobal('fetch', fetchMock)

    const entry = await fetchSrdEntry('dnd5e-2024', 'spell', 'fire-bolt')
    expect(entry.ref).toBe('srd-5.2:spell:fire-bolt')
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
      '/api/v1/srd/dnd5e-2024/entries/spell/fire-bolt',
    )
  })

  it('builds search queries with kind, search text and paging', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      jsonResponse({ items: [], total: 0, offset: 10, limit: 25 }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await searchSrdEntries('dnd5e-2024', {
      kind: 'spell',
      q: '  огненный шар ',
      limit: 25,
      offset: 10,
    })
    const url = String(fetchMock.mock.calls[0]?.[0])
    expect(url).toContain('/api/v1/srd/dnd5e-2024/entries?')
    expect(url).toContain('kind=spell')
    expect(url).toContain('limit=25')
    expect(url).toContain('offset=10')

    const parsed = new URL(url, 'http://localhost')
    expect(parsed.searchParams.get('q')).toBe('огненный шар')

    await searchSrdEntries('dnd5e-2024', {})
    const bareUrl = String(fetchMock.mock.calls[1]?.[0])
    const bareParsed = new URL(bareUrl, 'http://localhost')
    expect(bareParsed.searchParams.has('kind')).toBe(false)
    expect(bareParsed.searchParams.has('q')).toBe(false)
    expect(bareParsed.searchParams.get('limit')).toBe('60')
  })
})
