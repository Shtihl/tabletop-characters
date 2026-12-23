import { describe, expect, it } from 'vitest'

import {
  initials,
  isValidEmail,
  sanitizeNext,
  validateCharacterName,
  validateDisplayName,
  validateEmail,
  validatePassword,
} from '@/shared/validation'

describe('sanitizeNext', () => {
  it('accepts internal relative paths', () => {
    expect(sanitizeNext('/settings')).toBe('/settings')
    expect(sanitizeNext('/settings?tab=1#licenses')).toBe('/settings?tab=1#licenses')
    expect(sanitizeNext(['/about', '/settings'])).toBe('/about')
    expect(sanitizeNext('/')).toBe('/')
  })

  it('rejects external and malformed redirect targets', () => {
    expect(sanitizeNext('https://evil.example')).toBeNull()
    expect(sanitizeNext('//evil.example')).toBeNull()
    expect(sanitizeNext('/\\evil.example')).toBeNull()
    expect(sanitizeNext('/foo\\bar')).toBeNull()
    expect(sanitizeNext('javascript:alert(1)')).toBeNull()
    expect(sanitizeNext('/javascript:alert(1)')).toBeNull()
    expect(sanitizeNext('/set\ttings')).toBeNull()
    expect(sanitizeNext('settings')).toBeNull()
    expect(sanitizeNext(42)).toBeNull()
    expect(sanitizeNext(null)).toBeNull()
  })

  it('rejects auth routes to avoid redirect loops', () => {
    expect(sanitizeNext('/login')).toBeNull()
    expect(sanitizeNext('/login?next=/settings')).toBeNull()
    expect(sanitizeNext('/register')).toBeNull()
    expect(sanitizeNext('/auth/callback?status=ok')).toBeNull()
  })
})

describe('form validators', () => {
  it('validates email', () => {
    expect(isValidEmail('user@example.com')).toBe(true)
    expect(isValidEmail(' user@example.com ')).toBe(true)
    expect(isValidEmail('not-an-email')).toBe(false)
    expect(validateEmail('')).toBe('Введите email')
    expect(validateEmail('bad')).toBe('Некорректный email')
    expect(validateEmail('ok@example.com')).toBeNull()
  })

  it('validates password length', () => {
    expect(validatePassword('short')).toContain('минимум 8')
    expect(validatePassword('12345678')).toBeNull()
    expect(validatePassword('')).toBe('Введите пароль')
  })

  it('validates display name', () => {
    expect(validateDisplayName('   ')).toBe('Введите имя')
    expect(validateDisplayName('Иван')).toBeNull()
    expect(validateDisplayName('x'.repeat(101))).toContain('100')
  })

  it('validates character name', () => {
    expect(validateCharacterName('   ')).toBe('Введите имя персонажа')
    expect(validateCharacterName('  Арамиль  ')).toBeNull()
    expect(validateCharacterName('x'.repeat(100))).toBeNull()
    expect(validateCharacterName('x'.repeat(101))).toContain('100')
  })
})

describe('initials', () => {
  it('builds up to two uppercase initials', () => {
    expect(initials('Иван Иванов')).toBe('ИИ')
    expect(initials('  solo  ')).toBe('S')
    expect(initials('')).toBe('?')
    expect(initials('Ada Lovelace Byron')).toBe('AL')
  })
})
