import type { Theme } from './types'
import { getStoredTheme, storeTheme } from './validation'

let currentTheme: Theme = 'system'
let mediaListenerBound = false

const LIGHT_BACKGROUND = '#f4efe4'
const DARK_BACKGROUND = '#14121a'

function prefersLight(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-color-scheme: light)').matches
}

export function resolveTheme(theme: Theme): 'light' | 'dark' {
  if (theme === 'system') return prefersLight() ? 'light' : 'dark'
  return theme
}

export function applyTheme(theme: Theme, options: { persist?: boolean } = {}): void {
  currentTheme = theme
  if (options.persist) storeTheme(theme)
  if (typeof document === 'undefined') return
  const effective = resolveTheme(theme)
  document.documentElement.dataset.theme = effective
  document.documentElement.style.colorScheme = effective
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', effective === 'light' ? LIGHT_BACKGROUND : DARK_BACKGROUND)
}

export function initTheme(): Theme {
  const theme = getStoredTheme()
  applyTheme(theme)
  if (!mediaListenerBound && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mediaListenerBound = true
    const media = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = () => {
      if (currentTheme === 'system') applyTheme('system')
    }
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange)
    } else if (typeof media.addListener === 'function') {
      media.addListener(onChange)
    }
  }
  return theme
}

export function getCurrentTheme(): Theme {
  return currentTheme
}
