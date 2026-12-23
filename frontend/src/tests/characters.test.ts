import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ApiError,
  getCsrfToken,
  setCsrfToken,
} from '@/shared/api'
import {
  characterMeta,
  formatRelativeTime,
  pluralizeRu,
} from '@/shared/characters'
import type {
  CharacterDetail,
  CharacterListItem,
  CharactersPageResponse,
} from '@/shared/types'
import { useAuthStore } from '@/stores/auth'
import { useCharactersStore } from '@/stores/characters'
import { useUiStore } from '@/stores/ui'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function makeCharacter(overrides: Partial<CharacterListItem> = {}): CharacterListItem {
  return {
    id: 'c1',
    ruleset_code: 'dnd5e-2024',
    name: 'Арамиль',
    summary: {
      classes: [{ name: 'Wizard', level: 5, subclass: 'Evoker' }],
      level: 5,
      species: 'Elf',
      avatar_color: '#4C6FFF',
    },
    version: 1,
    status: 'active',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
    archived_at: null,
    ...overrides,
  }
}

function makeDetail(overrides: Partial<CharacterDetail> = {}): CharacterDetail {
  return { ...makeCharacter(overrides), data: {}, computed: {}, ...overrides }
}

function listResponse(items: CharacterListItem[], total = items.length): Response {
  const body: CharactersPageResponse = {
    items,
    total,
    page: 1,
    page_size: 100,
  }
  return jsonResponse(body)
}

interface Route {
  method: string
  url: string | RegExp
  response: () => Response | Promise<Response>
}

function mockFetch(routes: Route[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const route = routes.find((item) => {
      if (item.method !== method) return false
      if (typeof item.url === 'string') return item.url === url
      return item.url.test(url)
    })
    if (!route) throw new TypeError(`Unexpected request ${method} ${url}`)
    return route.response()
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function listRoute(response: () => Response | Promise<Response>): Route {
  return { method: 'GET', url: /^\/api\/v1\/characters\?/, response }
}

function bodyOf(fetchMock: ReturnType<typeof mockFetch>, index: number): unknown {
  const call = fetchMock.mock.calls[index]
  const raw = call?.[1]?.body
  return typeof raw === 'string' ? JSON.parse(raw) : undefined
}

beforeEach(() => {
  setActivePinia(createPinia())
  setCsrfToken('csrf-test')
})

describe('character helpers', () => {
  it('builds D&D and Daggerheart meta lines', () => {
    const labels = { level: (level: number) => `Ур. ${level}`, empty: 'Пустой лист' }
    const dnd = makeCharacter({
      summary: {
        classes: [
          { name: 'Wizard', level: 5, subclass: null },
          { name: 'Fighter', level: 2, subclass: null },
        ],
        level: 7,
        species: 'Elf',
        avatar_color: '#4C6FFF',
      },
    })
    expect(characterMeta(dnd, labels)).toBe('Elf · Wizard 5 / Fighter 2')

    const dh = makeCharacter({
      ruleset_code: 'daggerheart',
      summary: {
        classes: [{ name: 'Bard', level: 2, subclass: null }],
        level: 2,
        species: 'Ribbonbinder',
        avatar_color: '#7C5CFF',
      },
    })
    expect(characterMeta(dh, labels)).toBe('Ribbonbinder · Ур. 2')

    const empty = makeCharacter({
      summary: { classes: [], level: 0, species: null, avatar_color: '#4C6FFF' },
    })
    expect(characterMeta(empty, labels)).toBe('Пустой лист')
  })

  it('pluralizes Russian character counts', () => {
    const forms = { one: 'персонаж', few: 'персонажа', many: 'персонажей' }
    expect(pluralizeRu(1, forms)).toBe('персонаж')
    expect(pluralizeRu(3, forms)).toBe('персонажа')
    expect(pluralizeRu(5, forms)).toBe('персонажей')
    expect(pluralizeRu(11, forms)).toBe('персонажей')
    expect(pluralizeRu(21, forms)).toBe('персонаж')
    expect(pluralizeRu(22, forms)).toBe('персонажа')
  })

  it('formats relative update times', () => {
    const t = (key: string, params?: Record<string, unknown>) => {
      const map: Record<string, string> = {
        'characters.time.justNow': 'только что',
        'characters.time.minutesAgo': `${params?.n} мин назад`,
        'characters.time.hoursAgo': `${params?.n} ч назад`,
        'characters.time.yesterday': 'вчера',
        'characters.time.daysAgo': `${params?.n} дн назад`,
      }
      return map[key] ?? key
    }
    const now = Date.parse('2026-01-10T12:00:00Z')
    expect(formatRelativeTime('2026-01-10T11:59:40Z', now, t)).toBe('только что')
    expect(formatRelativeTime('2026-01-10T11:30:00Z', now, t)).toBe('30 мин назад')
    expect(formatRelativeTime('2026-01-10T09:00:00Z', now, t)).toBe('3 ч назад')
    expect(formatRelativeTime('2026-01-09T10:00:00Z', now, t)).toBe('вчера')
    expect(formatRelativeTime('2026-01-07T12:00:00Z', now, t)).toBe('3 дн назад')
    expect(formatRelativeTime('2025-12-20T12:00:00Z', now, t)).toBe('20.12.2025')
  })
})

describe('characters store list', () => {
  it('loads with current filters and builds query parameters', async () => {
    const fetchMock = mockFetch([listRoute(() => listResponse([makeCharacter()]))])
    const store = useCharactersStore()

    await store.load()
    expect(store.loaded).toBe(true)
    expect(store.items).toHaveLength(1)
    expect(store.total).toBe(1)

    const firstUrl = fetchMock.mock.calls[0]![0] as string
    const firstParams = new URLSearchParams(firstUrl.split('?')[1])
    expect(firstParams.get('status')).toBe('active')
    expect(firstParams.get('sort')).toBe('updated')
    expect(firstParams.get('page_size')).toBe('100')
    expect(firstParams.has('q')).toBe(false)
    expect(firstParams.has('ruleset')).toBe(false)

    await store.setQuery('  Wizard ')
    await store.setRuleset('daggerheart')
    await store.setStatus('archived')
    await store.setSort('name')

    const lastUrl = fetchMock.mock.calls.at(-1)![0] as string
    const lastParams = new URLSearchParams(lastUrl.split('?')[1])
    expect(lastParams.get('q')).toBe('Wizard')
    expect(lastParams.get('ruleset')).toBe('daggerheart')
    expect(lastParams.get('status')).toBe('archived')
    expect(lastParams.get('sort')).toBe('name')

    await store.resetFilters()
    const resetUrl = fetchMock.mock.calls.at(-1)![0] as string
    const resetParams = new URLSearchParams(resetUrl.split('?')[1])
    expect(resetParams.get('status')).toBe('active')
    expect(resetParams.get('sort')).toBe('updated')
    expect(resetParams.has('q')).toBe(false)
    expect(resetParams.has('ruleset')).toBe(false)
    expect(store.q).toBe('')
    expect(store.ruleset).toBeNull()
    expect(store.filterBadgeCount).toBe(0)
  })

  it('ignores stale list responses', async () => {
    let resolveFirst!: (response: Response) => void
    const first = new Promise<Response>((resolve) => {
      resolveFirst = resolve
    })
    let calls = 0
    mockFetch([
      listRoute(() => {
        calls += 1
        return calls === 1 ? first : listResponse([makeCharacter({ id: 'c2', name: 'Бран' })])
      }),
    ])
    const store = useCharactersStore()
    const p1 = store.load()
    const p2 = store.load()
    await p2
    expect(store.items[0]?.id).toBe('c2')
    resolveFirst(listResponse([makeCharacter({ id: 'c1' })]))
    await p1
    expect(store.items[0]?.id).toBe('c2')
  })

  it('surfaces load errors and retries', async () => {
    const fetchMock = mockFetch([
      listRoute(() => jsonResponse({ detail: 'Сервис недоступен' }, 503)),
    ])
    const store = useCharactersStore()
    await store.load()
    expect(store.loaded).toBe(false)
    expect(store.loading).toBe(false)
    expect(store.error).toContain('Сервис недоступен')

    vi.stubGlobal(
      'fetch',
      fetchMock.mockImplementation(async () => listResponse([makeCharacter()])),
    )
    await store.load()
    expect(store.error).toBeNull()
    expect(store.items).toHaveLength(1)
  })
})

describe('characters store mutations', () => {
  it('creates a character and inserts it when it matches the filters', async () => {
    const created = makeDetail({ id: 'c3', name: 'Новый' })
    const fetchMock = mockFetch([
      listRoute(() => listResponse([makeCharacter({ id: 'c2' })])),
      { method: 'POST', url: '/api/v1/characters', response: () => jsonResponse(created, 201) },
    ])
    const store = useCharactersStore()
    await store.load()
    const detail = await store.createCharacter('dnd5e-2024', '  Новый  ')
    expect(detail.id).toBe('c3')
    expect(bodyOf(fetchMock, 1)).toEqual({ ruleset_code: 'dnd5e-2024', name: 'Новый' })
    expect(store.items.map((item) => item.id)).toEqual(['c3', 'c2'])
    expect(store.total).toBe(2)
  })

  it('does not insert a created character that is hidden by filters', async () => {
    const created = makeDetail({ id: 'c3', ruleset_code: 'daggerheart', name: 'Новый' })
    mockFetch([
      listRoute(() => listResponse([makeCharacter({ id: 'c2' })])),
      { method: 'POST', url: '/api/v1/characters', response: () => jsonResponse(created, 201) },
    ])
    const store = useCharactersStore()
    await store.setRuleset('dnd5e-2024')
    const detail = await store.createCharacter('daggerheart', 'Новый')
    expect(detail.id).toBe('c3')
    expect(store.items.map((item) => item.id)).toEqual(['c2'])
    expect(store.total).toBe(1)
  })

  it('renames a character and updates the card', async () => {
    const renamed = makeDetail({ name: 'Новое имя', version: 2 })
    const fetchMock = mockFetch([
      listRoute(() => listResponse([makeCharacter()])),
      {
        method: 'PATCH',
        url: '/api/v1/characters/c1',
        response: () => jsonResponse(renamed),
      },
    ])
    const store = useCharactersStore()
    await store.load()
    await store.renameCharacter('c1', '  Новое имя  ')
    expect(bodyOf(fetchMock, 1)).toEqual({ name: 'Новое имя' })
    expect(store.items[0]?.name).toBe('Новое имя')
    expect(store.items[0]?.version).toBe(2)
    expect(store.total).toBe(1)
  })

  it('removes a renamed card that no longer matches the search query', async () => {
    const renamed = makeDetail({ name: 'Новое имя', version: 2 })
    mockFetch([
      listRoute(() => listResponse([makeCharacter()])),
      {
        method: 'PATCH',
        url: '/api/v1/characters/c1',
        response: () => jsonResponse(renamed),
      },
    ])
    const store = useCharactersStore()
    await store.setQuery('Арам')
    await store.renameCharacter('c1', 'Новое имя')
    expect(store.items).toHaveLength(0)
    expect(store.total).toBe(0)
  })

  it('removes a card locally when rename returns 404', async () => {
    mockFetch([
      listRoute(() => listResponse([makeCharacter()])),
      {
        method: 'PATCH',
        url: '/api/v1/characters/c1',
        response: () => jsonResponse({ detail: 'Персонаж не найден' }, 404),
      },
    ])
    const store = useCharactersStore()
    await store.load()
    await expect(store.renameCharacter('c1', 'Новое')).rejects.toBeInstanceOf(ApiError)
    expect(store.items).toHaveLength(0)
    expect(store.total).toBe(0)
  })

  it('archives optimistically and reverts on failure', async () => {
    let resolveArchive!: (response: Response) => void
    const pending = new Promise<Response>((resolve) => {
      resolveArchive = resolve
    })
    mockFetch([
      listRoute(() => listResponse([makeCharacter()])),
      { method: 'POST', url: '/api/v1/characters/c1/archive', response: () => pending },
    ])
    const store = useCharactersStore()
    await store.load()
    const promise = store.archiveCharacter('c1')
    expect(store.items).toHaveLength(0)
    expect(store.total).toBe(0)
    resolveArchive(jsonResponse({ detail: 'Сервис недоступен' }, 503))
    await expect(promise).rejects.toBeInstanceOf(ApiError)
    expect(store.items.map((item) => item.id)).toEqual(['c1'])
    expect(store.total).toBe(1)
    expect(store.lastArchived).toBeNull()
  })

  it('keeps the card archived in the all-status view and restores it inline', async () => {
    const archived = makeDetail({
      status: 'archived',
      archived_at: '2026-01-03T00:00:00Z',
      version: 2,
    })
    const restored = makeDetail({ status: 'active', archived_at: null, version: 3 })
    let archiveCalls = 0
    mockFetch([
      listRoute(() => listResponse([makeCharacter()])),
      {
        method: 'POST',
        url: '/api/v1/characters/c1/archive',
        response: () => {
          archiveCalls += 1
          return jsonResponse(archived)
        },
      },
      {
        method: 'POST',
        url: '/api/v1/characters/c1/restore',
        response: () => jsonResponse(restored),
      },
    ])
    const store = useCharactersStore()
    await store.setStatus('all')
    await store.archiveCharacter('c1')
    expect(archiveCalls).toBe(1)
    expect(store.items).toHaveLength(1)
    expect(store.items[0]?.status).toBe('archived')
    expect(store.total).toBe(1)

    await store.restoreCharacter('c1')
    expect(store.items[0]?.status).toBe('active')
    expect(store.items[0]?.version).toBe(3)
    expect(store.total).toBe(1)
  })

  it('returns an archived card to its previous position on undo restore', async () => {
    const first = makeCharacter({ id: 'c1', name: 'Арамиль' })
    const second = makeCharacter({ id: 'c2', name: 'Бран' })
    const archived = makeDetail({ id: 'c1', status: 'archived', version: 2 })
    const restored = makeDetail({ id: 'c1', status: 'active', version: 3 })
    mockFetch([
      listRoute(() => listResponse([first, second])),
      { method: 'POST', url: '/api/v1/characters/c1/archive', response: () => jsonResponse(archived) },
      { method: 'POST', url: '/api/v1/characters/c1/restore', response: () => jsonResponse(restored) },
    ])
    const store = useCharactersStore()
    await store.load()
    await store.archiveCharacter('c1')
    expect(store.items.map((item) => item.id)).toEqual(['c2'])
    expect(store.total).toBe(1)

    await store.restoreCharacter('c1')
    expect(store.items.map((item) => item.id)).toEqual(['c1', 'c2'])
    expect(store.total).toBe(2)
    expect(store.lastArchived).toBeNull()
  })

  it('removes an archived card from the archive view when restored', async () => {
    const archivedItem = makeCharacter({ id: 'c1', status: 'archived' })
    const restored = makeDetail({ id: 'c1', status: 'active', version: 2 })
    mockFetch([
      listRoute(() => listResponse([archivedItem])),
      { method: 'POST', url: '/api/v1/characters/c1/restore', response: () => jsonResponse(restored) },
    ])
    const store = useCharactersStore()
    await store.setStatus('archived')
    await store.restoreCharacter('c1')
    expect(store.items).toHaveLength(0)
    expect(store.total).toBe(0)
  })

  it('deletes a character and removes it locally on 404', async () => {
    mockFetch([
      listRoute(() => listResponse([makeCharacter()])),
      { method: 'DELETE', url: '/api/v1/characters/c1', response: () => new Response(null, { status: 204 }) },
    ])
    const store = useCharactersStore()
    await store.load()
    await store.deleteCharacter('c1')
    expect(store.items).toHaveLength(0)
    expect(store.total).toBe(0)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ detail: 'Персонаж не найден' }, 404)),
    )
    const store2 = useCharactersStore()
    store2.items = [makeCharacter({ id: 'c9' })]
    store2.total = 1
    await expect(store2.deleteCharacter('c9')).rejects.toBeInstanceOf(ApiError)
    expect(store2.items).toHaveLength(0)
    expect(store2.total).toBe(0)
  })

  it('keeps the card when deleting fails with a server error', async () => {
    mockFetch([
      listRoute(() => listResponse([makeCharacter()])),
      { method: 'DELETE', url: '/api/v1/characters/c1', response: () => jsonResponse({ detail: 'Сбой' }, 500) },
    ])
    const store = useCharactersStore()
    await store.load()
    await expect(store.deleteCharacter('c1')).rejects.toBeInstanceOf(ApiError)
    expect(store.items).toHaveLength(1)
    expect(store.total).toBe(1)
  })

  it('clears list state and filters when the auth state is cleared', () => {
    const auth = useAuthStore()
    const store = useCharactersStore()
    store.q = 'Wizard'
    store.ruleset = 'daggerheart'
    store.status = 'archived'
    store.sort = 'name'
    store.items = [makeCharacter()]
    store.total = 1
    store.loaded = true
    expect(store.hasNarrowingFilters).toBe(true)
    expect(store.filterBadgeCount).toBe(2)

    auth.clearAuthState()
    expect(store.items).toEqual([])
    expect(store.total).toBe(0)
    expect(store.loaded).toBe(false)
    expect(store.q).toBe('')
    expect(store.ruleset).toBeNull()
    expect(store.status).toBe('active')
    expect(store.sort).toBe('updated')
    expect(store.hasNarrowingFilters).toBe(false)
    expect(getCsrfToken()).toBeNull()
  })
})

describe('ui toast actions', () => {
  it('runs the toast action and dismisses the toast', () => {
    const ui = useUiStore()
    const action = vi.fn()
    const id = ui.notifyAction('Персонаж в архиве', 'Вернуть', action)
    expect(ui.toasts[0]).toMatchObject({ message: 'Персонаж в архиве', actionLabel: 'Вернуть' })
    ui.runAction(id)
    expect(action).toHaveBeenCalledTimes(1)
    expect(ui.toasts).toHaveLength(0)
  })
})
