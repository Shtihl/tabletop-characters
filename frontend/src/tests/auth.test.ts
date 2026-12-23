import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, getCsrfToken } from '@/shared/api'
import type { AuthResponse } from '@/shared/types'
import { useAuthStore } from '@/stores/auth'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function authPayload(overrides: Partial<AuthResponse> = {}): AuthResponse {
  return {
    user: {
      id: 'u1',
      email: 'hero@example.com',
      display_name: 'Герой',
      has_password: true,
      created_at: '2026-01-01T00:00:00Z',
    },
    identities: [],
    settings: { theme: 'dark', locale: 'ru', default_ruleset: 'dnd5e-2024' },
    csrf_token: 'csrf-auth',
    ...overrides,
  }
}

interface Route {
  method: string
  url: string
  response: () => Response | Promise<Response>
}

function mockFetch(routes: Route[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const route = routes.find((item) => item.method === method && item.url === url)
    if (!route) throw new TypeError(`Unexpected request ${method} ${url}`)
    return route.response()
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('auth store bootstrap', () => {
  it('loads an authenticated session on /auth/me', async () => {
    const payload = authPayload()
    mockFetch([{ method: 'GET', url: '/api/v1/auth/me', response: () => jsonResponse(payload) }])

    const auth = useAuthStore()
    await auth.bootstrap()

    expect(auth.status).toBe('ready')
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.displayName).toBe('Герой')
    expect(auth.hasPassword).toBe(true)
    expect(auth.settings).toEqual(payload.settings)
    expect(getCsrfToken()).toBe('csrf-auth')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('treats 401 as anonymous and fetches a CSRF token', async () => {
    mockFetch([
      {
        method: 'GET',
        url: '/api/v1/auth/me',
        response: () => jsonResponse({ detail: 'Требуется вход' }, 401),
      },
      {
        method: 'GET',
        url: '/api/v1/auth/csrf',
        response: () => jsonResponse({ csrf_token: 'csrf-anon' }),
      },
    ])

    const auth = useAuthStore()
    await auth.bootstrap()

    expect(auth.status).toBe('ready')
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.user).toBeNull()
    expect(getCsrfToken()).toBe('csrf-anon')
  })

  it('enters error state when the server is unavailable', async () => {
    mockFetch([
      {
        method: 'GET',
        url: '/api/v1/auth/me',
        response: () => jsonResponse({ detail: 'Сервис временно недоступен. Попробуйте позже.' }, 503),
      },
    ])

    const auth = useAuthStore()
    await auth.bootstrap()

    expect(auth.status).toBe('error')
    expect(auth.bootstrapError).toContain('Сервис временно недоступен')
  })

  it('does not refetch /auth/me once ready', async () => {
    const fetchMock = mockFetch([
      { method: 'GET', url: '/api/v1/auth/me', response: () => jsonResponse(authPayload()) },
    ])
    const auth = useAuthStore()
    await auth.bootstrap()
    await auth.bootstrap()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('auth store session actions', () => {
  it('logs in and applies the returned session', async () => {
    const fetchMock = mockFetch([
      { method: 'GET', url: '/api/v1/auth/csrf', response: () => jsonResponse({ csrf_token: 'anon' }) },
      {
        method: 'POST',
        url: '/api/v1/auth/login',
        response: () => jsonResponse(authPayload({ csrf_token: 'after-login' })),
      },
    ])

    const auth = useAuthStore()
    await auth.login(' Hero@Example.com ', 'password123')

    expect(auth.isAuthenticated).toBe(true)
    expect(getCsrfToken()).toBe('after-login')
    const loginCall = fetchMock.mock.calls.find(([url]) => url === '/api/v1/auth/login')
    expect(JSON.parse(loginCall![1]!.body as string)).toEqual({
      email: 'hero@example.com',
      password: 'password123',
    })
  })

  it('clears user state and scoped drafts on logout', async () => {
    mockFetch([
      { method: 'GET', url: '/api/v1/auth/me', response: () => jsonResponse(authPayload()) },
      { method: 'POST', url: '/api/v1/auth/logout', response: () => new Response(null, { status: 204 }) },
      { method: 'GET', url: '/api/v1/auth/csrf', response: () => jsonResponse({ csrf_token: 'anon' }) },
    ])
    localStorage.setItem('tc:wizard:u1:dnd5e', '{"step":2}')
    localStorage.setItem('tc:other', 'keep')
    localStorage.setItem('tc:theme', 'dark')

    const auth = useAuthStore()
    await auth.bootstrap()
    await auth.logout()

    expect(auth.isAuthenticated).toBe(false)
    expect(auth.status).toBe('ready')
    expect(localStorage.getItem('tc:wizard:u1:dnd5e')).toBeNull()
    expect(localStorage.getItem('tc:other')).toBe('keep')
    expect(getCsrfToken()).toBe('anon')
  })

  it('keeps local state when logout fails due to network error', async () => {
    mockFetch([
      { method: 'GET', url: '/api/v1/auth/me', response: () => jsonResponse(authPayload()) },
    ])
    const auth = useAuthStore()
    await auth.bootstrap()

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(auth.logout()).rejects.toBeInstanceOf(ApiError)
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user?.id).toBe('u1')
  })

  it('keeps wizard drafts when the session expires mid-work', async () => {
    mockFetch([
      { method: 'GET', url: '/api/v1/auth/me', response: () => jsonResponse(authPayload()) },
      { method: 'GET', url: '/api/v1/auth/csrf', response: () => jsonResponse({ csrf_token: 'anon' }) },
    ])
    localStorage.setItem('tc:wizard:u1:dnd5e', '{"step":2}')

    const auth = useAuthStore()
    await auth.bootstrap()
    await auth.handleSessionExpired()

    expect(auth.isAuthenticated).toBe(false)
    expect(localStorage.getItem('tc:wizard:u1:dnd5e')).toBe('{"step":2}')
  })

  it('sends password only for accounts that have one when deleting', async () => {
    const fetchMock = mockFetch([
      {
        method: 'GET',
        url: '/api/v1/auth/me',
        response: () =>
          jsonResponse(
            authPayload({
              user: {
                id: 'u2',
                email: null,
                display_name: 'OAuth User',
                has_password: false,
                created_at: '2026-01-01T00:00:00Z',
              },
              identities: [{ provider: 'yandex', linked_at: '2026-01-01T00:00:00Z', email_at_provider: null }],
            }),
          ),
      },
      { method: 'DELETE', url: '/api/v1/account', response: () => new Response(null, { status: 204 }) },
      { method: 'GET', url: '/api/v1/auth/csrf', response: () => jsonResponse({ csrf_token: 'anon' }) },
    ])

    const auth = useAuthStore()
    await auth.bootstrap()
    await auth.deleteAccount('ignored-password')

    const deleteCall = fetchMock.mock.calls.find(([url]) => url === '/api/v1/account')
    expect(deleteCall![1]!.body).toBeUndefined()
    expect(auth.isAuthenticated).toBe(false)
    expect(getCsrfToken()).toBe('anon')
  })
})

describe('auth store identity helpers', () => {
  it('allows unlinking only when another login method remains', async () => {
    mockFetch([
      {
        method: 'GET',
        url: '/api/v1/auth/me',
        response: () =>
          jsonResponse(
            authPayload({
              user: {
                id: 'u1',
                email: 'hero@example.com',
                display_name: 'Герой',
                has_password: false,
                created_at: '2026-01-01T00:00:00Z',
              },
              identities: [{ provider: 'yandex', linked_at: '2026-01-01T00:00:00Z', email_at_provider: null }],
            }),
          ),
      },
    ])
    const auth = useAuthStore()
    await auth.bootstrap()

    expect(auth.hasIdentity('yandex')).toBe(true)
    expect(auth.canUnlink('yandex')).toBe(false)
    expect(auth.canUnlink('google')).toBe(false)

    auth.user = { ...auth.user!, has_password: true }
    expect(auth.canUnlink('yandex')).toBe(true)
  })
})
