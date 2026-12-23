const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const THEME_STORAGE_KEY = 'tc:theme'

export const PASSWORD_MIN_LENGTH = 8
export const DISPLAY_NAME_MAX_LENGTH = 100
export const CHARACTER_NAME_MAX_LENGTH = 100

export function isValidEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim())
}

export function validateEmail(value: string): string | null {
  if (!value.trim()) return 'Введите email'
  if (!isValidEmail(value)) return 'Некорректный email'
  return null
}

export function validatePassword(value: string): string | null {
  if (!value) return 'Введите пароль'
  if (value.length < PASSWORD_MIN_LENGTH) {
    return `Пароль должен содержать минимум ${PASSWORD_MIN_LENGTH} символов`
  }
  if (value.length > 128) return 'Пароль слишком длинный'
  return null
}

export function validateLoginPassword(value: string): string | null {
  if (!value) return 'Введите пароль'
  if (value.length > 128) return 'Пароль слишком длинный'
  return null
}

export function validateDisplayName(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return 'Введите имя'
  if (trimmed.length > DISPLAY_NAME_MAX_LENGTH) {
    return `Имя не должно превышать ${DISPLAY_NAME_MAX_LENGTH} символов`
  }
  return null
}

export function validateCharacterName(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return 'Введите имя персонажа'
  if (trimmed.length > CHARACTER_NAME_MAX_LENGTH) {
    return `Имя не должно превышать ${CHARACTER_NAME_MAX_LENGTH} символов`
  }
  return null
}

/**
 * Accepts only internal relative SPA paths. Rejects protocol-relative URLs,
 * absolute URLs, schemes, backslashes and auth routes that could cause loops.
 */
export function sanitizeNext(raw: unknown): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null
  const path = value.trim()
  if (!path || path.length > 2000) return null
  if (!path.startsWith('/')) return null
  if (path.startsWith('//') || path.startsWith('/\\')) return null
  if (path.includes('\\')) return null
  if (/[\u0000-\u001f\u007f]/.test(path)) return null
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(path)) return null
  if (/^\/(login|register|auth)(\/|$|\?)/.test(path)) return null
  return path
}

export function getStoredTheme(): 'light' | 'dark' | 'system' {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY)
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  } catch {
    // Storage may be unavailable (private mode) — fall back to system theme.
  }
  return 'system'
}

export function storeTheme(theme: 'light' | 'dark' | 'system'): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Ignore storage failures.
  }
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const letters = parts.slice(0, 2).map((part) => Array.from(part)[0] ?? '')
  return letters.join('').toUpperCase() || '?'
}

export function safeNextFromQuery(raw: unknown): string | null {
  return sanitizeNext(raw)
}
