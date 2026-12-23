import { describe, expect, it, vi } from 'vitest'

import {
  ApiError,
  api,
  describeError,
  setCsrfToken,
  setUnauthorizedHandler,
} from '@/shared/api'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

describe('api client', () => {
  it('returns parsed JSON and sends credentials', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await api.get<{ ok: boolean }>('/rulesets')

    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('/api/v1/rulesets')
    expect(init).toMatchObject({ method: 'GET', credentials: 'same-origin' })
    expect(init.headers).toMatchObject({ Accept: 'application/json' })
  })

  it('handles 204 responses without parsing a body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
    setCsrfToken('csrf-1')

    await expect(api.delete<void>('/account')).resolves.toBeUndefined()
  })

  it('fetches an anonymous CSRF token before the first mutation', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ csrf_token: 'anon-csrf' }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 201))
    vi.stubGlobal('fetch', fetchMock)

    const result = await api.post<{ ok: boolean }>('/auth/login', {
      email: 'user@example.com',
      password: 'password123',
    })

    expect(result).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/v1/auth/csrf')
    const [url, init] = fetchMock.mock.calls[1]!
    expect(url).toBe('/api/v1/auth/login')
    expect(init.headers).toMatchObject({
      'Content-Type': 'application/json',
      'X-CSRF-Token': 'anon-csrf',
    })
    expect(JSON.parse(init.body as string)).toEqual({
      email: 'user@example.com',
      password: 'password123',
    })
  })

  it('normalizes string errors with status and Retry-After', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ detail: 'Слишком много попыток. Попробуйте позже' }, 429, {
            'Retry-After': '30',
          }),
        ),
    )
    setCsrfToken('csrf-1')

    const error = await api.post('/auth/login', {}).catch((err: unknown) => err)
    expect(error).toBeInstanceOf(ApiError)
    const apiError = error as ApiError
    expect(apiError.status).toBe(429)
    expect(apiError.retryAfter).toBe(30)
    expect(apiError.message).toBe('Слишком много попыток. Попробуйте позже')
    expect(describeError(apiError)).toContain('Повторите через 30 с.')
  })

  it('maps validation errors to field errors in Russian', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          {
            detail: [
              {
                loc: ['body', 'email'],
                field: 'email',
                msg: 'value is not a valid email address',
                type: 'value_error',
              },
              { loc: ['body', 'password'], field: 'password', msg: 'Слишком короткий пароль', type: 'value_error' },
            ],
          },
          422,
        ),
      ),
    )
    setCsrfToken('csrf-1')

    const error = (await api.post('/auth/register', {}).catch((err: unknown) => err)) as ApiError
    expect(error.status).toBe(422)
    expect(error.fieldErrors).toEqual({
      email: 'Некорректный email',
      password: 'Слишком короткий пароль',
    })
    expect(error.message).toContain('Некорректный email')
  })

  it('reports network failures as unavailable ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    const error = (await api.get('/rulesets').catch((err: unknown) => err)) as ApiError
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(0)
    expect(error.isNetwork).toBe(true)
    expect(error.isUnavailable).toBe(true)
    expect(error.message).toContain('Не удалось связаться с сервером')
  })

  it('marks 503 as unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ detail: 'Сервис недоступен' }, 503)))
    const error = (await api.get('/rulesets').catch((err: unknown) => err)) as ApiError
    expect(error.isUnavailable).toBe(true)
    expect(error.message).toBe('Сервис недоступен')
  })

  it('calls the unauthorized handler on 401 unless skipped', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => Promise.resolve(jsonResponse({ detail: 'Требуется вход' }, 401))),
    )

    await expect(api.get('/characters')).rejects.toBeInstanceOf(ApiError)
    expect(handler).toHaveBeenCalledTimes(1)

    await expect(api.get('/auth/me', { skipAuthRedirect: true })).rejects.toBeInstanceOf(ApiError)
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('rejects malformed JSON responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>oops</html>', { status: 200 })),
    )
    const error = (await api.get('/rulesets').catch((err: unknown) => err)) as ApiError
    expect(error.message).toContain('неожиданный ответ')
  })
})
