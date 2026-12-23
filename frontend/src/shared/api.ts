const API_BASE = '/api/v1'
const NETWORK_ERROR = 'Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.'
const UNEXPECTED_ERROR = 'Сервер вернул неожиданный ответ. Попробуйте ещё раз.'

export interface ValidationIssue {
  loc?: Array<string | number>
  field?: string
  msg?: string
  type?: string
}

export interface ApiErrorOptions {
  detail?: unknown
  fieldErrors?: Record<string, string>
  retryAfter?: number | null
  cause?: unknown
}

export class ApiError extends Error {
  readonly status: number
  readonly detail: unknown
  readonly fieldErrors: Record<string, string>
  readonly retryAfter: number | null

  constructor(status: number, message: string, options: ApiErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined)
    this.name = 'ApiError'
    this.status = status
    this.detail = options.detail ?? null
    this.fieldErrors = options.fieldErrors ?? {}
    this.retryAfter = options.retryAfter ?? null
  }

  get isNetwork(): boolean {
    return this.status === 0
  }

  get isUnavailable(): boolean {
    return this.status === 0 || this.status === 503
  }
}

let csrfToken: string | null = null
let unauthorizedHandler: (() => void) | null = null
let csrfRequest: Promise<string> | null = null

export function setCsrfToken(token: string | null): void {
  csrfToken = token
}

export function getCsrfToken(): string | null {
  return csrfToken
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

function fallbackMessage(status: number): string {
  if (status === 401) return 'Требуется вход'
  if (status === 403) return 'Запрос отклонён. Обновите страницу и попробуйте снова.'
  if (status === 404) return 'Данные не найдены'
  if (status === 409) return 'Конфликт данных. Обновите страницу и попробуйте снова.'
  if (status === 413) return 'Слишком большой запрос'
  if (status === 422) return 'Проверьте заполнение полей'
  if (status === 429) return 'Слишком много попыток. Попробуйте позже'
  if (status === 503) return 'Сервис временно недоступен. Попробуйте позже.'
  return `Не удалось выполнить запрос (${status})`
}

function humanizeIssue(issue: ValidationIssue): string {
  const msg = typeof issue.msg === 'string' ? issue.msg.trim() : ''
  if (msg && /[а-яё]/i.test(msg)) return msg
  switch (issue.type) {
    case 'missing':
      return 'Обязательное поле'
    case 'string_too_short':
      return 'Слишком короткое значение'
    case 'string_too_long':
      return 'Слишком длинное значение'
    case 'int_parsing':
    case 'int_type':
    case 'int_from_float':
      return 'Введите целое число'
    case 'string_type':
      return 'Ожидается строка'
    case 'value_error':
      if (msg.toLowerCase().includes('email')) return 'Некорректный email'
      return 'Некорректное значение'
    default:
      return msg && /^[\x20-\x7e]+$/.test(msg) ? 'Некорректное значение' : msg || 'Некорректное значение'
  }
}

function fieldFromIssue(issue: ValidationIssue): string {
  if (typeof issue.field === 'string' && issue.field) return issue.field
  if (Array.isArray(issue.loc)) {
    return issue.loc
      .filter((part) => !['body', 'query', 'path'].includes(String(part)))
      .join('.')
  }
  return ''
}

async function readError(response: Response): Promise<ApiError> {
  let payload: unknown = null
  try {
    const text = await response.text()
    if (text) {
      try {
        payload = JSON.parse(text)
      } catch {
        payload = text
      }
    }
  } catch {
    payload = null
  }

  let message = ''
  const fieldErrors: Record<string, string> = {}

  if (typeof payload === 'string' && payload.trim() && payload.length < 300) {
    message = payload.trim()
  } else if (payload && typeof payload === 'object' && 'detail' in payload) {
    const detail = (payload as { detail?: unknown }).detail
    if (typeof detail === 'string') {
      message = detail
    } else if (Array.isArray(detail)) {
      const messages: string[] = []
      for (const raw of detail) {
        if (raw && typeof raw === 'object') {
          const issue = raw as ValidationIssue
          const text = humanizeIssue(issue)
          const field = fieldFromIssue(issue)
          if (field && !fieldErrors[field]) fieldErrors[field] = text
          if (!messages.includes(text)) messages.push(text)
        } else if (typeof raw === 'string' && raw.trim()) {
          messages.push(raw.trim())
        }
      }
      message = messages.join('; ')
    }
  }

  if (!message) message = fallbackMessage(response.status)

  const retryHeader = response.headers.get('Retry-After')
  const retryAfter =
    retryHeader && /^\d+$/.test(retryHeader.trim()) ? Number(retryHeader.trim()) : null

  return new ApiError(response.status, message, {
    detail: payload,
    fieldErrors,
    retryAfter,
  })
}

export async function fetchCsrfToken(): Promise<string> {
  if (csrfRequest) return csrfRequest
  csrfRequest = (async () => {
    let response: Response
    try {
      response = await fetch(`${API_BASE}/auth/csrf`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
      })
    } catch (cause) {
      throw new ApiError(0, NETWORK_ERROR, { cause })
    }
    if (!response.ok) throw await readError(response)
    let data: unknown
    try {
      data = await response.json()
    } catch (cause) {
      throw new ApiError(response.status, UNEXPECTED_ERROR, { cause })
    }
    const token = (data as { csrf_token?: unknown }).csrf_token
    if (typeof token !== 'string' || !token) {
      throw new ApiError(response.status, UNEXPECTED_ERROR)
    }
    csrfToken = token
    return token
  })().finally(() => {
    csrfRequest = null
  })
  return csrfRequest
}

interface RequestOptions {
  method?: string
  body?: unknown
  skipAuthRedirect?: boolean
  headers?: Record<string, string>
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(method)
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...options.headers,
  }
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'

  if (mutating) {
    if (!csrfToken) await fetchCsrfToken()
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken
  }

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    })
  } catch (cause) {
    throw new ApiError(0, NETWORK_ERROR, { cause })
  }

  if (response.status === 204) return undefined as T

  if (!response.ok) {
    const error = await readError(response)
    if (response.status === 401 && !options.skipAuthRedirect && unauthorizedHandler) {
      unauthorizedHandler()
    }
    throw error
  }

  if (response.status === 202) return undefined as T

  let text: string
  try {
    text = await response.text()
  } catch (cause) {
    throw new ApiError(response.status, UNEXPECTED_ERROR, { cause })
  }
  if (!text) return undefined as T
  try {
    return JSON.parse(text) as T
  } catch (cause) {
    throw new ApiError(response.status, UNEXPECTED_ERROR, { cause })
  }
}

export const api = {
  get: <T>(path: string, options: Omit<RequestOptions, 'method' | 'body'> = {}) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(
    path: string,
    body?: unknown,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ) => apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(
    path: string,
    body?: unknown,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ) => apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(
    path: string,
    body?: unknown,
    options: Omit<RequestOptions, 'method' | 'body'> = {},
  ) => apiRequest<T>(path, { ...options, method: 'DELETE', body }),
}

export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429 && error.retryAfter !== null) {
      return `${error.message}. Повторите через ${error.retryAfter} с.`
    }
    return error.message
  }
  if (error instanceof Error && error.message) return error.message
  return 'Что-то пошло не так. Попробуйте ещё раз.'
}
