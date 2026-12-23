import { sanitizeNext } from './validation'

const OAUTH_NEXT_KEY = 'tc:oauth-next'

/**
 * Stores a safe `next` path (when provided) and sends the browser to the
 * provider start endpoint. Pass `undefined` to keep an already stored path
 * (used by the callback retry button).
 */
export function startOAuthLogin(provider = 'yandex', next?: string | null): void {
  if (next !== undefined) {
    try {
      const safe = sanitizeNext(next)
      if (safe) sessionStorage.setItem(OAUTH_NEXT_KEY, safe)
      else sessionStorage.removeItem(OAUTH_NEXT_KEY)
    } catch {
      // Session storage may be unavailable; continue without `next`.
    }
  }
  window.location.assign(`/api/v1/auth/oauth/${encodeURIComponent(provider)}/start`)
}

export function consumeOAuthNext(): string | null {
  try {
    const raw = sessionStorage.getItem(OAUTH_NEXT_KEY)
    sessionStorage.removeItem(OAUTH_NEXT_KEY)
    return sanitizeNext(raw)
  } catch {
    return null
  }
}
