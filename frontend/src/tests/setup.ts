import { afterEach, vi } from 'vitest'

import { setCsrfToken, setUnauthorizedHandler } from '@/shared/api'

afterEach(() => {
  setCsrfToken(null)
  setUnauthorizedHandler(null)
  localStorage.clear()
  sessionStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
